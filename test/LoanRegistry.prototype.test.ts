// A-07: дымовой тест прототипа — сквозной сценарий из спецификации A-05.
// Полный набор unit-тестов по правилам BR-1…BR-9 пишется в спринте 2.
import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

const USD = (n: number) => BigInt(Math.round(n * 1e6));
const DAY = 24 * 60 * 60;
// В реальности borrowerHash = keccak256(страна ‖ номер документа ‖ секрет PayFlow), вычисляется off-chain.
const ALICE = ethers.id("demo:alice");

describe("LoanRegistry — прототип (A-07)", function () {
  async function deploy() {
    const [admin, operator, aliceWallet, aliceNewWallet, stranger] = await ethers.getSigners();
    const registry = await ethers.deployContract("LoanRegistry", [admin.address]);
    await registry.grantRole(await registry.LENDER_ROLE(), operator.address);
    return { registry, admin, operator, aliceWallet, aliceNewWallet, stranger };
  }

  async function dueIn(days: number) {
    return BigInt((await networkHelpers.time.latest()) + days * DAY);
  }

  it("сквозной сценарий: выдача → отказ во втором займе → погашение → новый займ", async function () {
    const { registry, operator, aliceWallet, aliceNewWallet } = await networkHelpers.loadFixture(deploy);
    const asOperator = registry.connect(operator);

    // Выдача займа 200 USD, к возврату 210 (комиссия 5%)
    const due = await dueIn(30);
    await expect(asOperator.registerLoan(ALICE, aliceWallet.address, USD(200), due))
      .to.emit(registry, "LoanIssued")
      .withArgs(1n, ALICE, aliceWallet.address, operator.address, USD(200), USD(210), due);

    // Второй займ — отказ, даже с другого кошелька (защита от двойного кредитования)
    expect(await registry.canBorrow(ALICE, USD(100))).to.equal(false);
    await expect(asOperator.registerLoan(ALICE, aliceNewWallet.address, USD(100), await dueIn(30)))
      .to.be.revertedWithCustomError(registry, "OpenLoanLimitReached")
      .withArgs(ALICE, 1);

    // Частичное и полное погашение
    await expect(asOperator.recordRepayment(1, USD(100))).to.emit(registry, "LoanRepaid").withArgs(1n, USD(100), USD(110));
    await expect(asOperator.recordRepayment(1, USD(110))).to.emit(registry, "LoanClosed").withArgs(1n, ALICE);
    expect((await registry.getLoan(1)).status).to.equal(2n); // Repaid

    // Теперь новый займ разрешён
    expect(await registry.canBorrow(ALICE, USD(100))).to.equal(true);
    await asOperator.registerLoan(ALICE, aliceNewWallet.address, USD(100), await dueIn(30));

    const stats = await registry.getPoolStats();
    expect(stats.totalLoans).to.equal(2n);
    expect(stats.activeLoans).to.equal(1n);
    expect(stats.repaidLoans).to.equal(1n);
    expect(stats.totalPrincipalIssued).to.equal(USD(300));
    expect(stats.totalRepaid).to.equal(USD(210));
    expect(stats.outstanding).to.equal(USD(105));
    expect((await registry.getBorrowerLoans(ALICE)).length).to.equal(2);
  });

  it("дефолт после срока блокирует новые займы до взыскания", async function () {
    const { registry, operator, aliceWallet } = await networkHelpers.loadFixture(deploy);
    const asOperator = registry.connect(operator);
    await asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(10));

    await expect(asOperator.markDefaulted(1)).to.be.revertedWithCustomError(registry, "LoanNotOverdue");
    await networkHelpers.time.increase(11 * DAY);
    await expect(asOperator.markDefaulted(1)).to.emit(registry, "LoanDefaulted").withArgs(1n, ALICE, USD(105));

    await expect(asOperator.registerLoan(ALICE, aliceWallet.address, USD(50), await dueIn(10)))
      .to.be.revertedWithCustomError(registry, "OpenLoanLimitReached");

    await asOperator.recordRepayment(1, USD(105)); // взыскание
    const stats = await registry.getPoolStats();
    expect(stats.defaultedLoans).to.equal(0n);
    expect(stats.defaultedOutstanding).to.equal(0n);
    expect(await registry.canBorrow(ALICE, USD(50))).to.equal(true);
  });

  it("правила суммы, срока и доступа", async function () {
    const { registry, operator, aliceWallet, stranger } = await networkHelpers.loadFixture(deploy);
    const asOperator = registry.connect(operator);

    await expect(asOperator.registerLoan(ALICE, aliceWallet.address, USD(49.99), await dueIn(30)))
      .to.be.revertedWithCustomError(registry, "PrincipalOutOfRange");
    await expect(asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(91)))
      .to.be.revertedWithCustomError(registry, "InvalidDueDate");
    await expect(registry.connect(stranger).registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(30)))
      .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");

    // Максимальный займ 500 USD (к возврату 525) проходит при лимите долга 600
    await asOperator.registerLoan(ALICE, aliceWallet.address, USD(500), await dueIn(90));
    await expect(asOperator.recordRepayment(1, USD(526)))
      .to.be.revertedWithCustomError(registry, "RepaymentExceedsDebt")
      .withArgs(1n, USD(526), USD(525));
  });
});
