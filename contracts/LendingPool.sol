// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {IERC20, ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

import {LoanRegistry} from "./LoanRegistry.sol";

/// @title LendingPool — пул ликвидности инвесторов PayFlow
/// @notice Инвесторы вносят стейблкоины и получают доли пула (ERC-4626, токен pfUSD).
///         Пул выдаёт займы через LoanRegistry, принимает погашения от заёмщиков.
///         Комиссии по займам увеличивают стоимость долей, дефолты — уменьшают.
/// @dev Спецификация: docs/analysis/A-08-pool-spec.md.
///      Пулу нужна LENDER_ROLE в реестре. Погашение идёт сначала в тело займа, затем в комиссию.
contract LendingPool is ERC4626, AccessControl, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");

    LoanRegistry public immutable registry;

    /// @notice Непогашенное тело выданных займов, которые не списаны в дефолт.
    uint256 public receivables;

    /// @notice Непогашенное тело по каждому займу (для разделения погашения на тело и комиссию).
    mapping(uint256 loanId => uint256) public principalOutstanding;
    /// @notice Займ списан в дефолт: его тело уже исключено из receivables.
    mapping(uint256 loanId => bool) public writtenOff;

    event LoanFunded(uint256 indexed loanId, address indexed borrower, uint256 principal);
    event RepaymentReceived(uint256 indexed loanId, address indexed payer, uint256 amount, uint256 principalPart);
    event LoanWrittenOff(uint256 indexed loanId, uint256 principalLost);

    error InsufficientLiquidity(uint256 requested, uint256 available);
    error InvalidAddress();

    constructor(IERC20 asset_, LoanRegistry registry_, address admin)
        ERC4626(asset_)
        ERC20("PayFlow Pool Share", "pfUSD")
    {
        if (address(registry_) == address(0) || admin == address(0)) revert InvalidAddress();
        registry = registry_;
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    // ---------------------------------------------------------------------
    // Займы
    // ---------------------------------------------------------------------

    /// @notice Оформляет займ: проверка правил в реестре и перевод средств заёмщику.
    function issueLoan(bytes32 borrowerHash, address borrower, uint128 principal, uint64 dueDate)
        external
        onlyRole(OPERATOR_ROLE)
        nonReentrant
        returns (uint256 loanId)
    {
        uint256 cash = availableLiquidity();
        if (principal > cash) revert InsufficientLiquidity(principal, cash);

        loanId = registry.registerLoan(borrowerHash, borrower, principal, dueDate);
        principalOutstanding[loanId] = principal;
        receivables += principal;

        IERC20(asset()).safeTransfer(borrower, principal);
        emit LoanFunded(loanId, borrower, principal);
    }

    /// @notice Погашение займа. Платить может заёмщик или кто угодно за него
    ///         (нужен approve пулу на сумму платежа). Можно гасить и займ в дефолте.
    function repay(uint256 loanId, uint128 amount) external nonReentrant returns (uint128 remaining) {
        // Реестр проверяет: займ существует, выдан этим пулом, открыт, сумма не больше долга.
        remaining = registry.recordRepayment(loanId, amount);

        uint256 principalPart = Math.min(amount, principalOutstanding[loanId]);
        principalOutstanding[loanId] -= principalPart;
        if (!writtenOff[loanId]) receivables -= principalPart;

        IERC20(asset()).safeTransferFrom(msg.sender, address(this), amount);
        emit RepaymentReceived(loanId, msg.sender, amount, principalPart);
    }

    /// @notice Признаёт просроченный займ дефолтом и списывает его тело из активов пула.
    function markDefaulted(uint256 loanId) external onlyRole(OPERATOR_ROLE) {
        registry.markDefaulted(loanId);
        uint256 lost = principalOutstanding[loanId];
        writtenOff[loanId] = true;
        receivables -= lost;
        emit LoanWrittenOff(loanId, lost);
    }

    // ---------------------------------------------------------------------
    // ERC-4626: учёт активов и ограничение вывода свободной ликвидностью
    // ---------------------------------------------------------------------

    /// @notice Активы пула = свободные средства + непогашенное тело займов (без списанных).
    function totalAssets() public view override returns (uint256) {
        return availableLiquidity() + receivables;
    }

    function availableLiquidity() public view returns (uint256) {
        return IERC20(asset()).balanceOf(address(this));
    }

    /// @dev Вывести можно не больше свободной ликвидности: выданные займы ещё не вернулись.
    function maxWithdraw(address owner) public view override returns (uint256) {
        return Math.min(super.maxWithdraw(owner), availableLiquidity());
    }

    function maxRedeem(address owner) public view override returns (uint256) {
        return Math.min(super.maxRedeem(owner), _convertToShares(availableLiquidity(), Math.Rounding.Floor));
    }

    // ---------------------------------------------------------------------
    // Для инвесторов и дашборда
    // ---------------------------------------------------------------------

    struct PoolInfo {
        uint256 totalAssets;
        uint256 availableLiquidity;
        uint256 receivables;
        uint256 totalShares;
        uint256 sharePrice; // стоимость 1 доли в единицах актива (6 знаков)
        uint256 utilizationBps; // доля средств в займах, базисные пункты
    }

    function poolInfo() external view returns (PoolInfo memory info) {
        info.totalAssets = totalAssets();
        info.availableLiquidity = availableLiquidity();
        info.receivables = receivables;
        info.totalShares = totalSupply();
        info.sharePrice = convertToAssets(10 ** decimals());
        info.utilizationBps = info.totalAssets == 0 ? 0 : (receivables * 10_000) / info.totalAssets;
    }
}
