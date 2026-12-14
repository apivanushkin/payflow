// Спринт 2: unit-тесты LoanRegistry по бизнес-правилам BR-1…BR-9 (docs/analysis/A-05-contract-spec.md, раздел 7).
import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();
const { loadFixture, time } = networkHelpers;

const USD = (n: number) => BigInt(Math.round(n * 1e6));
const DAY = 24 * 60 * 60;
const ALICE = ethers.id("demo:alice");
const BOB = ethers.id("demo:bob");

enum Status {
  None,
  Active,
  Repaid,
  Defaulted,
}

async function dueIn(days: number) {
  return BigInt((await time.latest()) + days * DAY);
}

async function deploy() {
  const [admin, operator, operator2, aliceWallet, aliceWallet2, bobWallet, stranger] = await ethers.getSigners();
  const registry = await ethers.deployContract("LoanRegistry", [admin.address]);
  const LENDER_ROLE = await registry.LENDER_ROLE();
  await registry.grantRole(LENDER_ROLE, operator.address);
  await registry.grantRole(LENDER_ROLE, operator2.address);
  return {
    registry,
    asOperator: registry.connect(operator),
    asOperator2: registry.connect(operator2),
    LENDER_ROLE,
    admin,
    operator,
    operator2,
    aliceWallet,
    aliceWallet2,
    bobWallet,
    stranger,
  };
}

/** Реестр в лимитном режиме: до 3 открытых займов, долг не больше 600 USD. */
async function deployLimitMode() {
  const ctx = await deploy();
  const l = await ctx.registry.limits();
  await ctx.registry.setLimits({
    minPrincipal: l.minPrincipal,
    maxPrincipal: l.maxPrincipal,
    maxOutstanding: USD(600),
    maxOpenLoans: 3,
    maxTerm: l.maxTerm,
    feeBps: l.feeBps,
  });
  return ctx;
}

describe("LoanRegistry", function () {
  describe("Развёртывание", function () {
    it("назначает администратора и параметры по умолчанию", async function () {
      const { registry, admin } = await loadFixture(deploy);
      expect(await registry.hasRole(await registry.DEFAULT_ADMIN_ROLE(), admin.address)).to.equal(true);
      const l = await registry.limits();
      expect(l.minPrincipal).to.equal(USD(50));
      expect(l.maxPrincipal).to.equal(USD(500));
      expect(l.maxOutstanding).to.equal(USD(600));
      expect(l.maxOpenLoans).to.equal(1n);
      expect(l.maxTerm).to.equal(BigInt(90 * DAY));
      expect(l.feeBps).to.equal(500n);
      expect(await registry.loanCount()).to.equal(0n);
    });

    it("не разворачивается с нулевым администратором", async function () {
      const factory = await ethers.getContractFactory("LoanRegistry");
      await expect(ethers.deployContract("LoanRegistry", [ethers.ZeroAddress])).to.be.revertedWithCustomError(
        factory,
        "InvalidAdminAddress",
      );
    });
  });

  describe("BR-1, BR-2: сумма и срок (US-01)", function () {
    it("принимает границы диапазона 50 и 500 USD и считает комиссию 5%", async function () {
      const { registry, asOperator, aliceWallet, bobWallet } = await loadFixture(deploy);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(50), await dueIn(30));
      await asOperator.registerLoan(BOB, bobWallet.address, USD(500), await dueIn(30));
      expect((await registry.getLoan(1)).totalDue).to.equal(USD(52.5));
      expect((await registry.getLoan(2)).totalDue).to.equal(USD(525));
    });

    it("сохраняет все поля займа и генерирует LoanIssued", async function () {
      const { registry, asOperator, operator, aliceWallet } = await loadFixture(deploy);
      const due = await dueIn(30);
      await expect(asOperator.registerLoan(ALICE, aliceWallet.address, USD(200), due))
        .to.emit(registry, "LoanIssued")
        .withArgs(1n, ALICE, aliceWallet.address, operator.address, USD(200), USD(210), due);

      const loan = await registry.getLoan(1);
      expect(loan.borrowerHash).to.equal(ALICE);
      expect(loan.borrower).to.equal(aliceWallet.address);
      expect(loan.lender).to.equal(operator.address);
      expect(loan.principal).to.equal(USD(200));
      expect(loan.repaid).to.equal(0n);
      expect(loan.issuedAt).to.equal(BigInt(await time.latest()));
      expect(loan.dueDate).to.equal(due);
      expect(loan.status).to.equal(BigInt(Status.Active));
    });

    for (const amount of [49.99, 500.01, 0]) {
      it(`отклоняет сумму ${amount} USD`, async function () {
        const { registry, asOperator, aliceWallet } = await loadFixture(deploy);
        await expect(asOperator.registerLoan(ALICE, aliceWallet.address, USD(amount), await dueIn(30)))
          .to.be.revertedWithCustomError(registry, "PrincipalOutOfRange")
          .withArgs(USD(amount), USD(50), USD(500));
      });
    }

    it("принимает срок ровно 90 дней", async function () {
      const { asOperator, aliceWallet } = await loadFixture(deploy);
      // +1 секунда: следующий блок будет на секунду позже текущего
      const due = BigInt((await time.latest()) + 90 * DAY + 1);
      await expect(asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), due)).not.to.be.revert(ethers);
    });

    it("отклоняет срок в прошлом, сейчас и больше 90 дней", async function () {
      const { registry, asOperator, aliceWallet } = await loadFixture(deploy);
      const now = BigInt(await time.latest());
      for (const due of [now - 1n, now + 1n, now + BigInt(91 * DAY)]) {
        await expect(asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), due))
          .to.be.revertedWithCustomError(registry, "InvalidDueDate")
          .withArgs(due);
      }
    });

    it("отклоняет пустой hash и нулевой адрес", async function () {
      const { registry, asOperator, aliceWallet } = await loadFixture(deploy);
      await expect(
        asOperator.registerLoan(ethers.ZeroHash, aliceWallet.address, USD(100), await dueIn(30)),
      ).to.be.revertedWithCustomError(registry, "InvalidBorrowerHash");
      await expect(
        asOperator.registerLoan(ALICE, ethers.ZeroAddress, USD(100), await dueIn(30)),
      ).to.be.revertedWithCustomError(registry, "InvalidBorrowerAddress");
    });
  });

  describe("BR-3: один открытый займ (US-03)", function () {
    it("отклоняет второй займ, в том числе на другой кошелёк и от другого кредитора", async function () {
      const { registry, asOperator, asOperator2, aliceWallet, aliceWallet2 } = await loadFixture(deploy);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(30));

      await expect(asOperator.registerLoan(ALICE, aliceWallet.address, USD(50), await dueIn(30)))
        .to.be.revertedWithCustomError(registry, "OpenLoanLimitReached")
        .withArgs(ALICE, 1);
      await expect(
        asOperator.registerLoan(ALICE, aliceWallet2.address, USD(50), await dueIn(30)),
      ).to.be.revertedWithCustomError(registry, "OpenLoanLimitReached");
      await expect(
        asOperator2.registerLoan(ALICE, aliceWallet2.address, USD(50), await dueIn(30)),
      ).to.be.revertedWithCustomError(registry, "OpenLoanLimitReached");
    });

    it("не мешает другим клиентам", async function () {
      const { asOperator, aliceWallet, bobWallet } = await loadFixture(deploy);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(30));
      await expect(asOperator.registerLoan(BOB, bobWallet.address, USD(100), await dueIn(30))).not.to.be.revert(
        ethers,
      );
    });

    it("разрешает новый займ после полного погашения", async function () {
      const { registry, asOperator, aliceWallet } = await loadFixture(deploy);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(30));
      await asOperator.recordRepayment(1, USD(105));
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(30));
      expect(await registry.loanCount()).to.equal(2n);
    });
  });

  describe("BR-4: лимит долга (US-04)", function () {
    it("разрешает несколько займов в пределах лимита и отклоняет превышение", async function () {
      const { registry, asOperator, aliceWallet } = await loadFixture(deployLimitMode);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(300), await dueIn(30)); // долг 315
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(200), await dueIn(30)); // долг 525

      await expect(asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(30)))
        .to.be.revertedWithCustomError(registry, "OutstandingLimitExceeded")
        .withArgs(ALICE, USD(525), USD(105), USD(600));

      // Ровно до лимита: 525 + 71,4×1,05 = 599,97 → проходит
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(71.4), await dueIn(30));
      expect((await registry.getBorrowerState(ALICE)).openLoans).to.equal(3n);
    });

    it("ограничивает число открытых займов в лимитном режиме", async function () {
      const { registry, asOperator, aliceWallet } = await loadFixture(deployLimitMode);
      for (let i = 0; i < 3; i++) {
        await asOperator.registerLoan(ALICE, aliceWallet.address, USD(50), await dueIn(30));
      }
      await expect(asOperator.registerLoan(ALICE, aliceWallet.address, USD(50), await dueIn(30)))
        .to.be.revertedWithCustomError(registry, "OpenLoanLimitReached")
        .withArgs(ALICE, 3);
    });

    it("частичное погашение освобождает лимит", async function () {
      const { asOperator, aliceWallet } = await loadFixture(deployLimitMode);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(500), await dueIn(30)); // долг 525
      await expect(
        asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(30)),
      ).to.be.revert(ethers);
      await asOperator.recordRepayment(1, USD(100)); // долг 425
      await expect(asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(30))).not.to.be.revert(
        ethers,
      );
    });
  });

  describe("BR-5, BR-7: дефолт (US-05)", function () {
    it("нельзя признать дефолт до срока и в сам срок", async function () {
      const { registry, asOperator, aliceWallet } = await loadFixture(deploy);
      const due = await dueIn(10);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), due);
      await expect(asOperator.markDefaulted(1))
        .to.be.revertedWithCustomError(registry, "LoanNotOverdue")
        .withArgs(1n, due);
      await time.setNextBlockTimestamp(due);
      await expect(asOperator.markDefaulted(1)).to.be.revertedWithCustomError(registry, "LoanNotOverdue");
    });

    it("после срока займ становится дефолтным с остатком долга", async function () {
      const { registry, asOperator, aliceWallet } = await loadFixture(deploy);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(10));
      await asOperator.recordRepayment(1, USD(30));
      await time.increase(11 * DAY);
      await expect(asOperator.markDefaulted(1)).to.emit(registry, "LoanDefaulted").withArgs(1n, ALICE, USD(75));
      expect((await registry.getLoan(1)).status).to.equal(BigInt(Status.Defaulted));
    });

    it("дефолт блокирует новые займы, взыскание снимает блокировку", async function () {
      const { registry, asOperator, aliceWallet } = await loadFixture(deploy);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(10));
      await time.increase(11 * DAY);
      await asOperator.markDefaulted(1);

      expect(await registry.canBorrow(ALICE, USD(50))).to.equal(false);
      await expect(
        asOperator.registerLoan(ALICE, aliceWallet.address, USD(50), await dueIn(10)),
      ).to.be.revertedWithCustomError(registry, "OpenLoanLimitReached");

      await asOperator.recordRepayment(1, USD(50));
      expect((await registry.getLoan(1)).status).to.equal(BigInt(Status.Defaulted));
      await expect(asOperator.recordRepayment(1, USD(55))).to.emit(registry, "LoanClosed");
      expect((await registry.getLoan(1)).status).to.equal(BigInt(Status.Repaid));
      expect(await registry.canBorrow(ALICE, USD(50))).to.equal(true);
    });

    it("нельзя признать дефолт повторно или по погашенному займу", async function () {
      const { registry, asOperator, aliceWallet, bobWallet } = await loadFixture(deploy);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(10));
      await asOperator.registerLoan(BOB, bobWallet.address, USD(100), await dueIn(10));
      await asOperator.recordRepayment(2, USD(105));
      await time.increase(11 * DAY);
      await asOperator.markDefaulted(1);

      await expect(asOperator.markDefaulted(1))
        .to.be.revertedWithCustomError(registry, "LoanNotOpen")
        .withArgs(1n, Status.Defaulted);
      await expect(asOperator.markDefaulted(2))
        .to.be.revertedWithCustomError(registry, "LoanNotOpen")
        .withArgs(2n, Status.Repaid);
    });
  });

  describe("BR-6: погашение (US-02)", function () {
    it("частичное погашение уменьшает остаток, полное закрывает займ", async function () {
      const { registry, asOperator, aliceWallet } = await loadFixture(deploy);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(200), await dueIn(30));

      await expect(asOperator.recordRepayment(1, USD(10)))
        .to.emit(registry, "LoanRepaid")
        .withArgs(1n, USD(10), USD(200))
        .and.not.to.emit(registry, "LoanClosed");
      expect((await registry.getLoan(1)).status).to.equal(BigInt(Status.Active));

      await expect(asOperator.recordRepayment(1, USD(200)))
        .to.emit(registry, "LoanRepaid")
        .withArgs(1n, USD(200), 0n)
        .and.to.emit(registry, "LoanClosed")
        .withArgs(1n, ALICE);

      const loan = await registry.getLoan(1);
      expect(loan.repaid).to.equal(USD(210));
      expect(loan.status).to.equal(BigInt(Status.Repaid));
      expect((await registry.getBorrowerState(ALICE)).toArray()).to.deep.equal([0n, 1n, 0n]);
    });

    it("отклоняет переплату, нулевую сумму и погашение закрытого займа", async function () {
      const { registry, asOperator, aliceWallet } = await loadFixture(deploy);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(30));

      await expect(asOperator.recordRepayment(1, USD(105.01)))
        .to.be.revertedWithCustomError(registry, "RepaymentExceedsDebt")
        .withArgs(1n, USD(105.01), USD(105));
      await expect(asOperator.recordRepayment(1, 0)).to.be.revertedWithCustomError(registry, "ZeroAmount");

      await asOperator.recordRepayment(1, USD(105));
      await expect(asOperator.recordRepayment(1, 1))
        .to.be.revertedWithCustomError(registry, "LoanNotOpen")
        .withArgs(1n, Status.Repaid);
    });

    it("отклоняет погашение несуществующего займа", async function () {
      const { registry, asOperator } = await loadFixture(deploy);
      await expect(asOperator.recordRepayment(42, USD(1)))
        .to.be.revertedWithCustomError(registry, "LoanNotFound")
        .withArgs(42n);
      await expect(registry.getLoan(0)).to.be.revertedWithCustomError(registry, "LoanNotFound");
    });
  });

  describe("BR-8: роли и доступ (US-06)", function () {
    it("без LENDER_ROLE нельзя выдать, погасить или признать дефолт", async function () {
      const { registry, asOperator, stranger, aliceWallet, LENDER_ROLE } = await loadFixture(deploy);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(30));
      const asStranger = registry.connect(stranger);

      await expect(asStranger.registerLoan(BOB, aliceWallet.address, USD(100), await dueIn(30)))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount")
        .withArgs(stranger.address, LENDER_ROLE);
      await expect(asStranger.recordRepayment(1, USD(1))).to.be.revertedWithCustomError(
        registry,
        "AccessControlUnauthorizedAccount",
      );
      await expect(asStranger.markDefaulted(1)).to.be.revertedWithCustomError(
        registry,
        "AccessControlUnauthorizedAccount",
      );
    });

    it("кредитор не может проводить операции по чужому займу", async function () {
      const { registry, asOperator, asOperator2, operator2, aliceWallet } = await loadFixture(deploy);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(10));
      await expect(asOperator2.recordRepayment(1, USD(1)))
        .to.be.revertedWithCustomError(registry, "NotLoanLender")
        .withArgs(1n, operator2.address);
      await time.increase(11 * DAY);
      await expect(asOperator2.markDefaulted(1)).to.be.revertedWithCustomError(registry, "NotLoanLender");
    });

    it("после отзыва роли оператор теряет доступ", async function () {
      const { registry, asOperator, operator, aliceWallet, LENDER_ROLE } = await loadFixture(deploy);
      await expect(registry.revokeRole(LENDER_ROLE, operator.address))
        .to.emit(registry, "RoleRevoked")
        .withArgs(LENDER_ROLE, operator.address, (await ethers.getSigners())[0].address);
      await expect(
        asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(30)),
      ).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
    });

    it("только администратор меняет параметры и роли", async function () {
      const { registry, asOperator, operator, stranger, LENDER_ROLE } = await loadFixture(deploy);
      const l = await registry.limits();
      const newLimits = {
        minPrincipal: l.minPrincipal,
        maxPrincipal: l.maxPrincipal,
        maxOutstanding: l.maxOutstanding,
        maxOpenLoans: 2,
        maxTerm: l.maxTerm,
        feeBps: l.feeBps,
      };
      await expect(asOperator.setLimits(newLimits))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount")
        .withArgs(operator.address, await registry.DEFAULT_ADMIN_ROLE());
      await expect(asOperator.grantRole(LENDER_ROLE, stranger.address)).to.be.revertedWithCustomError(
        registry,
        "AccessControlUnauthorizedAccount",
      );
      await expect(registry.setLimits(newLimits)).to.emit(registry, "LimitsUpdated");
      expect((await registry.limits()).maxOpenLoans).to.equal(2n);
    });

    it("setLimits отклоняет некорректные параметры", async function () {
      const { registry } = await loadFixture(deploy);
      const ok = {
        minPrincipal: USD(50),
        maxPrincipal: USD(500),
        maxOutstanding: USD(600),
        maxOpenLoans: 1,
        maxTerm: 90 * DAY,
        feeBps: 500,
      };
      const bad = [
        { ...ok, minPrincipal: 0n },
        { ...ok, minPrincipal: USD(501) },
        { ...ok, maxOutstanding: USD(499) },
        { ...ok, maxOpenLoans: 0 },
        { ...ok, maxTerm: 0 },
        { ...ok, feeBps: 3001 },
      ];
      for (const l of bad) {
        await expect(registry.setLimits(l)).to.be.revertedWithCustomError(registry, "InvalidLimits");
      }
      await expect(registry.setLimits({ ...ok, feeBps: 3000 })).not.to.be.revert(ethers);
    });

    it("смена параметров не меняет уже выданные займы", async function () {
      const { registry, asOperator, aliceWallet } = await loadFixture(deploy);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(30));
      const l = await registry.limits();
      await registry.setLimits({
        minPrincipal: l.minPrincipal,
        maxPrincipal: l.maxPrincipal,
        maxOutstanding: l.maxOutstanding,
        maxOpenLoans: l.maxOpenLoans,
        maxTerm: l.maxTerm,
        feeBps: 1000,
      });
      expect((await registry.getLoan(1)).totalDue).to.equal(USD(105));
    });
  });

  describe("История клиента (US-07)", function () {
    it("возвращает все займы клиента и его состояние", async function () {
      const { registry, asOperator, aliceWallet, bobWallet } = await loadFixture(deploy);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(30));
      await asOperator.registerLoan(BOB, bobWallet.address, USD(200), await dueIn(30));
      await asOperator.recordRepayment(1, USD(105));
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(300), await dueIn(30));

      expect((await registry.getBorrowerLoanIds(ALICE)).toArray()).to.deep.equal([1n, 3n]);
      const loans = await registry.getBorrowerLoans(ALICE);
      expect(loans.map((l) => l.status)).to.deep.equal([BigInt(Status.Repaid), BigInt(Status.Active)]);
      expect(loans.map((l) => l.principal)).to.deep.equal([USD(100), USD(300)]);

      const state = await registry.getBorrowerState(ALICE);
      expect(state.openLoans).to.equal(1n);
      expect(state.totalLoans).to.equal(2n);
      expect(state.outstanding).to.equal(USD(315));
    });

    it("для нового клиента история пуста", async function () {
      const { registry } = await loadFixture(deploy);
      expect((await registry.getBorrowerLoans(ALICE)).toArray()).to.deep.equal([]);
      expect((await registry.getBorrowerState(ALICE)).toArray()).to.deep.equal([0n, 0n, 0n]);
    });

    it("canBorrow совпадает с результатом registerLoan", async function () {
      const { registry, asOperator, aliceWallet } = await loadFixture(deployLimitMode);
      expect(await registry.canBorrow(ALICE, USD(49))).to.equal(false);
      expect(await registry.canBorrow(ALICE, USD(501))).to.equal(false);
      expect(await registry.canBorrow(ALICE, USD(500))).to.equal(true);
      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(500), await dueIn(30)); // долг 525
      expect(await registry.canBorrow(ALICE, USD(71.4))).to.equal(true); // 599,97
      expect(await registry.canBorrow(ALICE, USD(71.5))).to.equal(false); // 600,075
    });
  });

  describe("BR-9: статистика пула (US-08)", function () {
    it("статистика совпадает с суммой по событиям", async function () {
      const { registry, asOperator, asOperator2, aliceWallet, bobWallet } = await loadFixture(deploy);
      const CAROL = ethers.id("demo:carol");

      await asOperator.registerLoan(ALICE, aliceWallet.address, USD(100), await dueIn(10)); // 1 → дефолт
      await asOperator.registerLoan(BOB, bobWallet.address, USD(200), await dueIn(30)); // 2 → погашен
      await asOperator2.registerLoan(CAROL, bobWallet.address, USD(300), await dueIn(30)); // 3 → частично
      await asOperator.recordRepayment(1, USD(20));
      await asOperator.recordRepayment(2, USD(210));
      await asOperator2.recordRepayment(3, USD(15));
      await time.increase(11 * DAY);
      await asOperator.markDefaulted(1);

      const issued = await registry.queryFilter(registry.filters.LoanIssued());
      const repaid = await registry.queryFilter(registry.filters.LoanRepaid());
      const closed = await registry.queryFilter(registry.filters.LoanClosed());
      const defaulted = await registry.queryFilter(registry.filters.LoanDefaulted());

      const sum = (xs: bigint[]) => xs.reduce((a, b) => a + b, 0n);
      const totalDue = sum(issued.map((e) => e.args.totalDue));
      const totalRepaid = sum(repaid.map((e) => e.args.amount));

      const s = await registry.getPoolStats();
      expect(s.totalLoans).to.equal(BigInt(issued.length));
      expect(s.repaidLoans).to.equal(BigInt(closed.length));
      expect(s.defaultedLoans).to.equal(BigInt(defaulted.length));
      expect(s.activeLoans).to.equal(BigInt(issued.length - closed.length - defaulted.length));
      expect(s.totalPrincipalIssued).to.equal(sum(issued.map((e) => e.args.principal)));
      expect(s.totalRepaid).to.equal(totalRepaid);
      expect(s.outstanding).to.equal(totalDue - totalRepaid);
      expect(s.defaultedOutstanding).to.equal(sum(defaulted.map((e) => e.args.outstanding)));

      // Ручная сверка с ожидаемыми значениями
      expect(s.totalPrincipalIssued).to.equal(USD(600));
      expect(s.outstanding).to.equal(USD(85 + 300)); // 105−20 по займу 1 и 315−15 по займу 3
      expect(s.defaultedOutstanding).to.equal(USD(85));
    });
  });
});
