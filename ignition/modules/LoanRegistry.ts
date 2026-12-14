import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

/**
 * Деплой LoanRegistry.
 * Администратор — аккаунт, который деплоит (в продуктиве права затем передаются мультиподписи).
 * Параметр (необязательный): operator — кошелёк оператора PayFlow, получает LENDER_ROLE.
 *   По умолчанию — тот же аккаунт, что удобно для демо.
 * Пример: npx hardhat ignition deploy ignition/modules/LoanRegistry.ts --network sepolia --verify
 */
export default buildModule("LoanRegistryModule", (m) => {
  const admin = m.getAccount(0);
  const operator = m.getParameter("operator", admin);

  const registry = m.contract("LoanRegistry", [admin]);
  const lenderRole = m.staticCall(registry, "LENDER_ROLE");
  m.call(registry, "grantRole", [lenderRole, operator]);

  return { registry };
});
