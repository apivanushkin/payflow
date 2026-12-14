// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title TestUSD (tUSD) — тестовый стейблкоин для демонстрации
/// @notice Только для тестовых сетей. Заменяет USDC: те же 6 знаков после запятой.
///         Любой может получить тестовые токены через faucet (как кран тестового ETH).
contract TestUSD is ERC20 {
    uint256 public constant FAUCET_AMOUNT = 10_000e6;

    constructor() ERC20("PayFlow Test USD", "tUSD") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    /// @notice Выдаёт вызывающему 10 000 tUSD.
    function faucet() external {
        _mint(msg.sender, FAUCET_AMOUNT);
    }
}
