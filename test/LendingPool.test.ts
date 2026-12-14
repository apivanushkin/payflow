// Спринт 3: тесты LendingPool (US-10, US-11, US-12) и сквозной интеграционный сценарий (T-02).
import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();
const { loadFixture, time } = networkHelpers;

const USD = (n: number) => BigInt(Math.round(n * 1e6));
const DAY = 24 * 60 * 60;
const ALICE = ethers.id("demo:alice");
const BOB = ethers.id("demo:bob");

async function dueIn(days: number) {
  return BigInt((await time.latest()) + days * DAY);
}

async function deploy() {
  const [admin, operator, investor, investor2, alice, bob, stranger] = await ethers.getSigners();

  const token = await ethers.deployContract("TestUSD");
  const registry = await ethers.deployContract("LoanRegistry", [admin.address]);
  const pool = await ethers.deployContract("LendingPool", [
    await token.getAddress(),
    await registry.getAddress(),
    admin.address,
  ]);
  await registry.grantRole(await registry.LENDER_ROLE(), await pool.getAddress());
  await pool.grantRole(await pool.OPERATOR_ROLE(), operator.address);

  for (const s of [investor, investor2, alice, bob]) {
    await token.connect(s).faucet();
    await token.connect(s).approve(await pool.getAddress(), ethers.MaxUint256);
  }
  // Заёмщики начинают без средств, чтобы было видно, что займ пришёл из пула
  await token.connect(alice).transfer(stranger.address, await token.balanceOf(alice.address));
  await token.connect(bob).transfer(stranger.address, await token.balanceOf(bob.address));

  return { token, registry, pool, asOperator: pool.connect(operator), admin, operator, investor, investor2, alice, bob, stranger };
}

/** Пул с депозитом инвестора 1000 tUSD. */
async function deployFunded() {
  const ctx = await deploy();
  await ctx.pool.connect(ctx.investor).deposit(USD(1000), ctx.investor.address);
  return ctx;
}

describe("LendingPool", function () {
  describe("Депозиты инвесторов (US-10)", function () {
    it("TestUSD: 6 знаков и кран на 10 000 tUSD", async function () {
      const { token, investor } = await loadFixture(deploy);
      expect(await token.decimals()).to.equal(6n);
      expect(await token.symbol()).to.equal("tUSD");
      expect(await token.balanceOf(investor.address)).to.equal(USD(10_000));
    });

    it("депозит выдаёт доли 1:1 в пустом пуле", async function () {
      const { pool, token, investor } = await loadFixture(deploy);
      await expect(pool.connect(investor).deposit(USD(1000), investor.address))
        .to.emit(pool, "Deposit")
        .withArgs(investor.address, investor.address, USD(1000), USD(1000));
      expect(await pool.balanceOf(investor.address)).to.equal(USD(1000));
      expect(await pool.totalAssets()).to.equal(USD(1000));
      expect(await token.balanceOf(await pool.getAddress())).to.equal(USD(1000));
      expect(await pool.symbol()).to.equal("pfUSD");
    });

    it("свободные средства можно вывести полностью", async function () {
      const { pool, token, investor } = await loadFixture(deployFunded);
      await pool.connect(investor).withdraw(USD(1000), investor.address, investor.address);
      expect(await pool.balanceOf(investor.address)).to.equal(0n);
      expect(await token.balanceOf(investor.address)).to.equal(USD(10_000));
    });
  });

  describe("Выдача займа из пула (US-11)", function () {
    it("переводит средства заёмщику и регистрирует займ в реестре", async function () {
      const { pool, registry, token, asOperator, alice } = await loadFixture(deployFunded);
      const poolAddr = await pool.getAddress();

      await expect(asOperator.issueLoan(ALICE, alice.address, USD(200), await dueIn(30)))
        .to.emit(pool, "LoanFunded")
        .withArgs(1n, alice.address, USD(200))
        .and.to.emit(registry, "LoanIssued");

      expect(await token.balanceOf(alice.address)).to.equal(USD(200));
      expect((await registry.getLoan(1)).lender).to.equal(poolAddr);
      const info = await pool.poolInfo();
      expect(info.availableLiquidity).to.equal(USD(800));
      expect(info.receivables).to.equal(USD(200));
      expect(info.totalAssets).to.equal(USD(1000)); // выдача займа не меняет стоимость пула
      expect(info.utilizationBps).to.equal(2000n);
    });

    it("отклоняет займ сверх свободной ликвидности", async function () {
      const { pool, asOperator, alice, bob } = await loadFixture(deploy);
      await pool.connect((await ethers.getSigners())[2]).deposit(USD(300), (await ethers.getSigners())[2].address);
      await asOperator.issueLoan(ALICE, alice.address, USD(200), await dueIn(30));
      await expect(asOperator.issueLoan(BOB, bob.address, USD(150), await dueIn(30)))
        .to.be.revertedWithCustomError(pool, "InsufficientLiquidity")
        .withArgs(USD(150), USD(100));
    });

    it("правила реестра действуют и через пул (двойное кредитование)", async function () {
      const { registry, asOperator, alice, bob } = await loadFixture(deployFunded);
      await asOperator.issueLoan(ALICE, alice.address, USD(100), await dueIn(30));
      await expect(
        asOperator.issueLoan(ALICE, bob.address, USD(100), await dueIn(30)),
      ).to.be.revertedWithCustomError(registry, "OpenLoanLimitReached");
    });

    it("только оператор пула выдаёт займы и признаёт дефолт", async function () {
      const { pool, stranger, alice } = await loadFixture(deployFunded);
      await expect(
        pool.connect(stranger).issueLoan(ALICE, alice.address, USD(100), await dueIn(30)),
      ).to.be.revertedWithCustomError(pool, "AccessControlUnauthorizedAccount");
      await expect(pool.connect(stranger).markDefaulted(1)).to.be.revertedWithCustomError(
        pool,
        "AccessControlUnauthorizedAccount",
      );
    });
  });

  describe("Погашение заёмщиком (US-02, US-11)", function () {
    it("частичное и полное погашение возвращают средства в пул, комиссия — доход инвесторов", async function () {
      const { pool, registry, token, asOperator, alice, stranger } = await loadFixture(deployFunded);
      await asOperator.issueLoan(ALICE, alice.address, USD(200), await dueIn(30));
      await token.connect(stranger).transfer(alice.address, USD(10)); // «доход» на комиссию

      await expect(pool.connect(alice).repay(1, USD(150)))
        .to.emit(pool, "RepaymentReceived")
        .withArgs(1n, alice.address, USD(150), USD(150));
      expect(await pool.receivables()).to.equal(USD(50));

      await expect(pool.connect(alice).repay(1, USD(60)))
        .to.emit(pool, "RepaymentReceived")
        .withArgs(1n, alice.address, USD(60), USD(50)) // 50 — тело, 10 — комиссия
        .and.to.emit(registry, "LoanClosed");

      const info = await pool.poolInfo();
      expect(info.receivables).to.equal(0n);
      expect(info.availableLiquidity).to.equal(USD(1010));
      expect(info.totalAssets).to.equal(USD(1010));
      expect(info.sharePrice).to.equal(USD(1.01) - 1n); // ERC-4626 округляет в пользу пула
    });

    it("за заёмщика может заплатить третье лицо", async function () {
      const { pool, registry, asOperator, alice, investor2 } = await loadFixture(deployFunded);
      await asOperator.issueLoan(ALICE, alice.address, USD(100), await dueIn(30));
      await pool.connect(investor2).repay(1, USD(105));
      expect((await registry.getLoan(1)).status).to.equal(2n);
    });

    it("переплата и погашение без approve отклоняются", async function () {
      const { pool, registry, token, asOperator, alice, bob, stranger } = await loadFixture(deployFunded);
      await asOperator.issueLoan(ALICE, alice.address, USD(100), await dueIn(30));
      await expect(pool.connect(alice).repay(1, USD(106))).to.be.revertedWithCustomError(
        registry,
        "RepaymentExceedsDebt",
      );
      await token.connect(stranger).transfer(bob.address, USD(105));
      await token.connect(bob).approve(await pool.getAddress(), 0);
      await expect(pool.connect(bob).repay(1, USD(105))).to.be.revertedWithCustomError(
        token,
        "ERC20InsufficientAllowance",
      );
    });
  });

  describe("Дефолт и взыскание (US-05)", function () {
    it("дефолт списывает тело займа, взыскание возвращает стоимость", async function () {
      const { pool, asOperator, alice, token, stranger } = await loadFixture(deployFunded);
      await asOperator.issueLoan(ALICE, alice.address, USD(200), await dueIn(10));
      await pool.connect(alice).repay(1, USD(50));
      await time.increase(11 * DAY);

      await expect(asOperator.markDefaulted(1)).to.emit(pool, "LoanWrittenOff").withArgs(1n, USD(150));
      let info = await pool.poolInfo();
      expect(info.receivables).to.equal(0n);
      expect(info.totalAssets).to.equal(USD(850)); // инвесторы видят убыток сразу

      await token.connect(stranger).transfer(alice.address, USD(10));
      await pool.connect(alice).repay(1, USD(160)); // взыскание всего долга: 150 тела + 10 комиссии
      info = await pool.poolInfo();
      expect(info.totalAssets).to.equal(USD(1010));
      expect(info.receivables).to.equal(0n);
    });
  });

  describe("Вывод средств (US-12)", function () {
    it("вывод ограничен свободной ликвидностью", async function () {
      const { pool, asOperator, investor, alice } = await loadFixture(deployFunded);
      await asOperator.issueLoan(ALICE, alice.address, USD(400), await dueIn(30));

      expect(await pool.maxWithdraw(investor.address)).to.equal(USD(600));
      expect(await pool.maxRedeem(investor.address)).to.equal(USD(600));
      await expect(
        pool.connect(investor).withdraw(USD(601), investor.address, investor.address),
      ).to.be.revertedWithCustomError(pool, "ERC4626ExceededMaxWithdraw");
      await pool.connect(investor).withdraw(USD(600), investor.address, investor.address);
      expect(await pool.balanceOf(investor.address)).to.equal(USD(400));
    });

    it("второй инвестор входит по текущей цене доли и делит доход пропорционально", async function () {
      const { pool, asOperator, investor, investor2, alice, token, stranger } = await loadFixture(deployFunded);
      await asOperator.issueLoan(ALICE, alice.address, USD(500), await dueIn(30));
      await token.connect(stranger).transfer(alice.address, USD(25));
      await pool.connect(alice).repay(1, USD(525)); // пул: 1025

      await pool.connect(investor2).deposit(USD(1025), investor2.address);
      const s1 = await pool.balanceOf(investor.address);
      const s2 = await pool.balanceOf(investor2.address);
      expect(s2).to.be.closeTo(s1, 2n); // равные доли за равную стоимость

      expect(await pool.convertToAssets(s1)).to.be.closeTo(USD(1025), 2n);
    });
  });

  describe("T-02: сквозной сценарий для демо", function () {
    it("инвестор → займ → отказ во втором займе → погашение → доход инвестора", async function () {
      const { pool, registry, token, asOperator, investor, alice, stranger } = await loadFixture(deploy);

      // 1. Инвестор вносит 1000 tUSD
      await pool.connect(investor).deposit(USD(1000), investor.address);

      // 2. PayFlow проверяет клиента и выдаёт 300 tUSD
      expect(await registry.canBorrow(ALICE, USD(300))).to.equal(true);
      await asOperator.issueLoan(ALICE, alice.address, USD(300), await dueIn(30));
      expect(await token.balanceOf(alice.address)).to.equal(USD(300));

      // 3. Попытка второго займа — отказ
      expect(await registry.canBorrow(ALICE, USD(100))).to.equal(false);
      await expect(
        asOperator.issueLoan(ALICE, alice.address, USD(100), await dueIn(30)),
      ).to.be.revertedWithCustomError(registry, "OpenLoanLimitReached");

      // 4. Фрилансер получает доход и гасит займ двумя платежами
      await token.connect(stranger).transfer(alice.address, USD(15));
      await pool.connect(alice).repay(1, USD(200));
      await pool.connect(alice).repay(1, USD(115));

      // 5. Инвестор видит результат и выводит средства с доходом 1,5%
      const stats = await registry.getPoolStats();
      expect(stats.repaidLoans).to.equal(1n);
      expect(stats.outstanding).to.equal(0n);
      const max = await pool.maxWithdraw(investor.address);
      expect(max).to.be.closeTo(USD(1015), 1n);
      await pool.connect(investor).withdraw(max, investor.address, investor.address);
      expect(await token.balanceOf(investor.address)).to.be.closeTo(USD(10_015), 1n);
    });
  });
});
