// Сквозное демо на локальной сети Hardhat: всё, что показывается на защите, одной командой.
// Запуск: npx hardhat run scripts/demo.ts
import { network } from "hardhat";
import { exportRegistryEvents } from "./lib/events.js";

const { ethers } = await network.create();
const [admin, operator, investor, alice, employer] = await ethers.getSigners();
const USD = (n: number) => BigInt(Math.round(n * 1e6));
const fmt = (v: bigint) => `${(Number(v) / 1e6).toFixed(2)} tUSD`;
const ALICE = ethers.id("demo:alice"); // в реальности — хеш документа с секретом PayFlow
const step = (s: string) => console.log(`\n▶ ${s}`);

step("Деплой: TestUSD, LoanRegistry, LendingPool; роли");
const token = await ethers.deployContract("TestUSD");
const registry = await ethers.deployContract("LoanRegistry", [admin.address]);
const pool = await ethers.deployContract("LendingPool", [token, registry, admin.address]);
await registry.grantRole(await registry.LENDER_ROLE(), pool);
await pool.grantRole(await pool.OPERATOR_ROLE(), operator.address);
console.log(`  реестр ${await registry.getAddress()}\n  пул    ${await pool.getAddress()}`);

step("Инвестор вносит 1000 tUSD в пул");
await token.connect(investor).faucet();
await token.connect(investor).approve(pool, USD(1000));
await pool.connect(investor).deposit(USD(1000), investor.address);
console.log(`  доли инвестора: ${(Number(await pool.balanceOf(investor.address)) / 1e6).toFixed(2)} pfUSD`);

step("PayFlow проверяет клиента (canBorrow) и выдаёт займ 300 tUSD на 30 дней");
console.log(`  canBorrow: ${await registry.canBorrow(ALICE, USD(300))}`);
const due = BigInt(Math.floor(Date.now() / 1000) + 30 * 24 * 3600);
await pool.connect(operator).issueLoan(ALICE, alice.address, USD(300), due);
console.log(`  баланс фрилансера: ${fmt(await token.balanceOf(alice.address))} — получено за один блок`);

step("Попытка второго займа тому же клиенту");
try {
  await pool.connect(operator).issueLoan(ALICE, employer.address, USD(100), due);
  console.log("  ✗ займ выдан — так быть не должно");
} catch (e: any) {
  const err = registry.interface.parseError(e.data ?? e.info?.error?.data ?? "0x");
  console.log(`  ✓ отказ: ${err?.name ?? e.shortMessage}`);
}

step("Фрилансер получает оплату заказа и гасит займ двумя платежами");
await token.connect(employer).faucet();
await token.connect(employer).transfer(alice.address, USD(15));
await token.connect(alice).approve(pool, USD(315));
await pool.connect(alice).repay(1, USD(200));
await pool.connect(alice).repay(1, USD(115));
console.log(`  статус займа: ${["None", "Active", "Repaid", "Defaulted"][Number((await registry.getLoan(1)).status)]}`);

step("Инвестор смотрит статистику и стоимость своей доли");
const s = await registry.getPoolStats();
const p = await pool.poolInfo();
console.log(`  займов: ${s.totalLoans}, погашено: ${s.repaidLoans}, выдано: ${fmt(s.totalPrincipalIssued)}, возвращено: ${fmt(s.totalRepaid)}`);
console.log(`  активы пула: ${fmt(p.totalAssets)}, цена доли: ${(Number(p.sharePrice) / 1e6).toFixed(4)}`);
console.log(`  инвестор может вывести: ${fmt(await pool.maxWithdraw(investor.address))}`);

step("Аудитор выгружает историю операций");
const n = await exportRegistryEvents(registry, "loan-history-demo.csv");
console.log(`  событий: ${n} → loan-history-demo.csv`);
