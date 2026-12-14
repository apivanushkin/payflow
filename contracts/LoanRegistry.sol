// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title LoanRegistry — общий реестр микрозаймов PayFlow
/// @notice Хранит историю займов клиентов и проверяет правила против двойного кредитования.
///         Деньги не хранит: движение средств выполняет LendingPool (спринт 3).
/// @dev Спецификация: docs/analysis/A-05-contract-spec.md.
///      Суммы — в минимальных единицах стейблкоина с 6 знаками (50 USD = 50_000_000).
contract LoanRegistry is AccessControl {
    // ---------------------------------------------------------------------
    // Константы и типы
    // ---------------------------------------------------------------------

    bytes32 public constant LENDER_ROLE = keccak256("LENDER_ROLE");
    uint16 public constant MAX_FEE_BPS = 3_000; // 30%
    uint16 private constant BPS_DENOMINATOR = 10_000;

    enum LoanStatus {
        None,
        Active,
        Repaid,
        Defaulted
    }

    struct Loan {
        bytes32 borrowerHash;
        address borrower;
        address lender;
        uint128 principal;
        uint128 totalDue;
        uint128 repaid;
        uint64 issuedAt;
        uint64 dueDate;
        LoanStatus status;
    }

    struct BorrowerState {
        uint32 openLoans; // Active + Defaulted
        uint32 totalLoans;
        uint128 outstanding; // непогашенный долг по открытым займам
    }

    struct Limits {
        uint128 minPrincipal;
        uint128 maxPrincipal;
        uint128 maxOutstanding;
        uint32 maxOpenLoans;
        uint32 maxTerm; // секунды
        uint16 feeBps;
    }

    struct Stats {
        uint256 totalLoans;
        uint256 activeLoans;
        uint256 repaidLoans;
        uint256 defaultedLoans; // сейчас в дефолте
        uint256 totalPrincipalIssued;
        uint256 totalRepaid;
        uint256 outstanding; // текущий долг по всем открытым займам
        uint256 defaultedOutstanding; // из него — по займам в дефолте
    }

    // ---------------------------------------------------------------------
    // Состояние
    // ---------------------------------------------------------------------

    Limits public limits;

    Stats private _stats;
    mapping(uint256 loanId => Loan) private _loans; // loanId начинается с 1
    mapping(bytes32 borrowerHash => uint256[]) private _borrowerLoanIds;
    mapping(bytes32 borrowerHash => BorrowerState) private _borrowerState;

    // ---------------------------------------------------------------------
    // События
    // ---------------------------------------------------------------------

    event LoanIssued(
        uint256 indexed loanId,
        bytes32 indexed borrowerHash,
        address borrower,
        address indexed lender,
        uint128 principal,
        uint128 totalDue,
        uint64 dueDate
    );
    event LoanRepaid(uint256 indexed loanId, uint128 amount, uint128 remaining);
    event LoanClosed(uint256 indexed loanId, bytes32 indexed borrowerHash);
    event LoanDefaulted(uint256 indexed loanId, bytes32 indexed borrowerHash, uint128 outstanding);
    event LimitsUpdated(Limits newLimits);

    // ---------------------------------------------------------------------
    // Ошибки
    // ---------------------------------------------------------------------

    error InvalidBorrowerHash();
    error InvalidBorrowerAddress();
    error PrincipalOutOfRange(uint128 principal, uint128 min, uint128 max);
    error InvalidDueDate(uint64 dueDate);
    error OpenLoanLimitReached(bytes32 borrowerHash, uint32 openLoans);
    error OutstandingLimitExceeded(bytes32 borrowerHash, uint128 outstanding, uint128 requested, uint128 limit);
    error LoanNotFound(uint256 loanId);
    error NotLoanLender(uint256 loanId, address caller);
    error ZeroAmount();
    error LoanNotOpen(uint256 loanId, LoanStatus status);
    error RepaymentExceedsDebt(uint256 loanId, uint128 amount, uint128 remaining);
    error LoanNotOverdue(uint256 loanId, uint64 dueDate);
    error InvalidLimits();
    error InvalidAdminAddress();

    // ---------------------------------------------------------------------
    // Конструктор
    // ---------------------------------------------------------------------

    /// @param admin Адрес администратора (в продуктиве — мультиподпись).
    constructor(address admin) {
        if (admin == address(0)) revert InvalidAdminAddress();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _setLimits(
            Limits({
                minPrincipal: 50e6,
                maxPrincipal: 500e6,
                maxOutstanding: 600e6,
                maxOpenLoans: 1,
                maxTerm: 90 days,
                feeBps: 500
            })
        );
    }

    // ---------------------------------------------------------------------
    // Кредитор: выдача, погашение, дефолт
    // ---------------------------------------------------------------------

    /// @notice Регистрирует новый займ, если клиент проходит все правила.
    function registerLoan(bytes32 borrowerHash, address borrower, uint128 principal, uint64 dueDate)
        external
        onlyRole(LENDER_ROLE)
        returns (uint256 loanId)
    {
        if (borrowerHash == bytes32(0)) revert InvalidBorrowerHash();
        if (borrower == address(0)) revert InvalidBorrowerAddress();

        Limits memory l = limits;
        if (principal < l.minPrincipal || principal > l.maxPrincipal) {
            revert PrincipalOutOfRange(principal, l.minPrincipal, l.maxPrincipal);
        }
        if (dueDate <= block.timestamp || dueDate > block.timestamp + l.maxTerm) {
            revert InvalidDueDate(dueDate);
        }

        BorrowerState storage b = _borrowerState[borrowerHash];
        if (b.openLoans >= l.maxOpenLoans) revert OpenLoanLimitReached(borrowerHash, b.openLoans);

        uint128 totalDue = principal + uint128((uint256(principal) * l.feeBps) / BPS_DENOMINATOR);
        if (uint256(b.outstanding) + totalDue > l.maxOutstanding) {
            revert OutstandingLimitExceeded(borrowerHash, b.outstanding, totalDue, l.maxOutstanding);
        }

        loanId = ++_stats.totalLoans;
        _loans[loanId] = Loan({
            borrowerHash: borrowerHash,
            borrower: borrower,
            lender: msg.sender,
            principal: principal,
            totalDue: totalDue,
            repaid: 0,
            issuedAt: uint64(block.timestamp),
            dueDate: dueDate,
            status: LoanStatus.Active
        });
        _borrowerLoanIds[borrowerHash].push(loanId);

        b.openLoans += 1;
        b.totalLoans += 1;
        b.outstanding += totalDue;

        _stats.activeLoans += 1;
        _stats.totalPrincipalIssued += principal;
        _stats.outstanding += totalDue;

        emit LoanIssued(loanId, borrowerHash, borrower, msg.sender, principal, totalDue, dueDate);
    }

    /// @notice Фиксирует погашение (частичное или полное). Можно гасить и займ в дефолте (взыскание).
    function recordRepayment(uint256 loanId, uint128 amount)
        external
        onlyRole(LENDER_ROLE)
        returns (uint128 remaining)
    {
        Loan storage loan = _ownLoan(loanId);
        if (amount == 0) revert ZeroAmount();

        LoanStatus status = loan.status;
        if (status != LoanStatus.Active && status != LoanStatus.Defaulted) revert LoanNotOpen(loanId, status);

        uint128 remainingBefore = loan.totalDue - loan.repaid;
        if (amount > remainingBefore) revert RepaymentExceedsDebt(loanId, amount, remainingBefore);

        remaining = remainingBefore - amount;
        loan.repaid += amount;

        BorrowerState storage b = _borrowerState[loan.borrowerHash];
        b.outstanding -= amount;

        _stats.totalRepaid += amount;
        _stats.outstanding -= amount;
        if (status == LoanStatus.Defaulted) _stats.defaultedOutstanding -= amount;

        emit LoanRepaid(loanId, amount, remaining);

        if (remaining == 0) {
            loan.status = LoanStatus.Repaid;
            b.openLoans -= 1;
            _stats.repaidLoans += 1;
            if (status == LoanStatus.Defaulted) {
                _stats.defaultedLoans -= 1;
            } else {
                _stats.activeLoans -= 1;
            }
            emit LoanClosed(loanId, loan.borrowerHash);
        }
    }

    /// @notice Признаёт просроченный займ дефолтным. Долг остаётся и блокирует новые займы клиента.
    function markDefaulted(uint256 loanId) external onlyRole(LENDER_ROLE) {
        Loan storage loan = _ownLoan(loanId);
        if (loan.status != LoanStatus.Active) revert LoanNotOpen(loanId, loan.status);
        if (block.timestamp <= loan.dueDate) revert LoanNotOverdue(loanId, loan.dueDate);

        loan.status = LoanStatus.Defaulted;
        uint128 outstanding = loan.totalDue - loan.repaid;

        _stats.activeLoans -= 1;
        _stats.defaultedLoans += 1;
        _stats.defaultedOutstanding += outstanding;

        emit LoanDefaulted(loanId, loan.borrowerHash, outstanding);
    }

    // ---------------------------------------------------------------------
    // Администратор
    // ---------------------------------------------------------------------

    /// @notice Меняет параметры. Уже выданные займы не затрагиваются.
    function setLimits(Limits calldata newLimits) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setLimits(newLimits);
    }

    // ---------------------------------------------------------------------
    // Чтение
    // ---------------------------------------------------------------------

    function getLoan(uint256 loanId) external view returns (Loan memory) {
        return _existingLoan(loanId);
    }

    function getBorrowerLoanIds(bytes32 borrowerHash) external view returns (uint256[] memory) {
        return _borrowerLoanIds[borrowerHash];
    }

    function getBorrowerLoans(bytes32 borrowerHash) external view returns (Loan[] memory loans) {
        uint256[] storage ids = _borrowerLoanIds[borrowerHash];
        loans = new Loan[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) {
            loans[i] = _loans[ids[i]];
        }
    }

    function getBorrowerState(bytes32 borrowerHash) external view returns (BorrowerState memory) {
        return _borrowerState[borrowerHash];
    }

    /// @notice Пройдёт ли новый займ по лимитам клиента (без проверки срока).
    function canBorrow(bytes32 borrowerHash, uint128 principal) external view returns (bool) {
        Limits memory l = limits;
        if (principal < l.minPrincipal || principal > l.maxPrincipal) return false;
        BorrowerState memory b = _borrowerState[borrowerHash];
        if (b.openLoans >= l.maxOpenLoans) return false;
        uint256 totalDue = uint256(principal) + (uint256(principal) * l.feeBps) / BPS_DENOMINATOR;
        return uint256(b.outstanding) + totalDue <= l.maxOutstanding;
    }

    function getPoolStats() external view returns (Stats memory) {
        return _stats;
    }

    function loanCount() external view returns (uint256) {
        return _stats.totalLoans;
    }

    // ---------------------------------------------------------------------
    // Внутренние
    // ---------------------------------------------------------------------

    function _existingLoan(uint256 loanId) private view returns (Loan storage loan) {
        loan = _loans[loanId];
        if (loan.status == LoanStatus.None) revert LoanNotFound(loanId);
    }

    function _ownLoan(uint256 loanId) private view returns (Loan storage loan) {
        loan = _existingLoan(loanId);
        if (loan.lender != msg.sender) revert NotLoanLender(loanId, msg.sender);
    }

    function _setLimits(Limits memory l) private {
        if (
            l.minPrincipal == 0 || l.minPrincipal > l.maxPrincipal || l.maxPrincipal > l.maxOutstanding
                || l.maxOpenLoans == 0 || l.maxTerm == 0 || l.feeBps > MAX_FEE_BPS
        ) revert InvalidLimits();
        limits = l;
        emit LimitsUpdated(l);
    }
}
