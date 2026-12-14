import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

/**
 * Деплой всей системы PayFlow Chain: TestUSD → LoanRegistry → LendingPool и настройка ролей.
 * Администратор — аккаунт, который деплоит (в продуктиве права затем передаются мультиподписи).
 * Параметр (необязательный): operator — кошелёк оператора PayFlow, получает OPERATOR_ROLE в пуле.
 *   По умолчанию — тот же аккаунт, что удобно для демо.
 * Пример: npx hardhat ignition deploy ignition/modules/PayFlow.ts --network sepolia --verify
 */
export default buildModule("PayFlowModule", (m) => {
  const admin = m.getAccount(0);
  const operator = m.getParameter("operator", admin);

  const token = m.contract("TestUSD");
  const registry = m.contract("LoanRegistry", [admin]);
  const pool = m.contract("LendingPool", [token, registry, admin]);

  // Займы выдаёт пул: ему нужна роль кредитора в реестре
  const lenderRole = m.staticCall(registry, "LENDER_ROLE");
  m.call(registry, "grantRole", [lenderRole, pool], { id: "GrantLenderRoleToPool" });

  const operatorRole = m.staticCall(pool, "OPERATOR_ROLE");
  m.call(pool, "grantRole", [operatorRole, operator], { id: "GrantOperatorRole" });

  return { token, registry, pool };
});
