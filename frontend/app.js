// PayFlow Chain — веб-интерфейс (US-13, US-14). Без сборки: ethers v6 из CDN.
import { ethers } from "https://cdn.jsdelivr.net/npm/ethers@6/dist/ethers.min.js";
import { ADDRESSES, CHAIN_ID } from "./config.js";

const REGISTRY_ABI = [
  "function getPoolStats() view returns (tuple(uint256 totalLoans,uint256 activeLoans,uint256 repaidLoans,uint256 defaultedLoans,uint256 totalPrincipalIssued,uint256 totalRepaid,uint256 outstanding,uint256 defaultedOutstanding))",
  "function getBorrowerLoans(bytes32) view returns (tuple(bytes32 borrowerHash,address borrower,address lender,uint128 principal,uint128 totalDue,uint128 repaid,uint64 issuedAt,uint64 dueDate,uint8 status)[])",
  "function getBorrowerLoanIds(bytes32) view returns (uint256[])",
  "function getBorrowerState(bytes32) view returns (tuple(uint32 openLoans,uint32 totalLoans,uint128 outstanding))",
  "function canBorrow(bytes32,uint128) view returns (bool)",
  "error PrincipalOutOfRange(uint128 principal,uint128 min,uint128 max)",
  "error InvalidDueDate(uint64 dueDate)",
  "error OpenLoanLimitReached(bytes32 borrowerHash,uint32 openLoans)",
  "error OutstandingLimitExceeded(bytes32 borrowerHash,uint128 outstanding,uint128 requested,uint128 limit)",
  "error LoanNotFound(uint256 loanId)",
  "error NotLoanLender(uint256 loanId,address caller)",
  "error ZeroAmount()",
  "error LoanNotOpen(uint256 loanId,uint8 status)",
  "error RepaymentExceedsDebt(uint256 loanId,uint128 amount,uint128 remaining)",
  "error LoanNotOverdue(uint256 loanId,uint64 dueDate)",
  "error InvalidBorrowerHash()",
  "error InvalidBorrowerAddress()",
];
const POOL_ABI = [
  "function poolInfo() view returns (tuple(uint256 totalAssets,uint256 availableLiquidity,uint256 receivables,uint256 totalShares,uint256 sharePrice,uint256 utilizationBps))",
  "function balanceOf(address) view returns (uint256)",
  "function maxWithdraw(address) view returns (uint256)",
  "function deposit(uint256 assets,address receiver) returns (uint256)",
  "function withdraw(uint256 assets,address receiver,address owner) returns (uint256)",
  "function issueLoan(bytes32,address,uint128,uint64) returns (uint256)",
  "function repay(uint256,uint128) returns (uint128)",
  "function markDefaulted(uint256)",
  "error InsufficientLiquidity(uint256 requested,uint256 available)",
  "error AccessControlUnauthorizedAccount(address account,bytes32 neededRole)",
  "error ERC4626ExceededMaxWithdraw(address owner,uint256 assets,uint256 max)",
];
const TOKEN_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function faucet()",
  "error ERC20InsufficientBalance(address sender,uint256 balance,uint256 needed)",
];

const ERROR_TEXT = {
  PrincipalOutOfRange: "Сумма вне допустимого диапазона 50–500 tUSD",
  InvalidDueDate: "Срок должен быть в будущем и не больше 90 дней",
  OpenLoanLimitReached: "У клиента уже есть открытый займ — двойное кредитование заблокировано",
  OutstandingLimitExceeded: "Превышен лимит долга клиента",
  LoanNotFound: "Займ с таким номером не найден",
  NotLoanLender: "Этот займ выдан другим кредитором",
  ZeroAmount: "Сумма должна быть больше нуля",
  LoanNotOpen: "Займ уже закрыт",
  RepaymentExceedsDebt: "Сумма больше остатка долга",
  LoanNotOverdue: "Срок займа ещё не наступил",
  InvalidBorrowerHash: "Пустой идентификатор клиента",
  InvalidBorrowerAddress: "Некорректный адрес кошелька",
  InsufficientLiquidity: "В пуле недостаточно свободных средств",
  AccessControlUnauthorizedAccount: "У этого кошелька нет прав на операцию",
  ERC4626ExceededMaxWithdraw: "Нельзя вывести больше доступного: часть средств выдана в займы",
  ERC20InsufficientBalance: "Недостаточно tUSD на кошельке",
};
const STATUS = ["—", "Активен", "Погашен", "Дефолт"];

const $ = (id) => document.getElementById(id);
const usd = (v) => (Number(v) / 1e6).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const toUnits = (s) => ethers.parseUnits(String(s || "0"), 6);
const log = (msg, cls = "") => {
  const line = document.createElement("div");
  line.className = cls;
  line.textContent = `${new Date().toLocaleTimeString("ru-RU")}  ${msg}`;
  $("log").prepend(line);
};

let provider, signer, account, registry, pool, token;
const interfaces = [REGISTRY_ABI, POOL_ABI, TOKEN_ABI].map((abi) => new ethers.Interface(abi));

function explainError(e) {
  const data = e?.data ?? e?.info?.error?.data ?? e?.error?.data;
  if (typeof data === "string" && data.length >= 10) {
    for (const iface of interfaces) {
      try {
        const parsed = iface.parseError(data);
        if (parsed) return ERROR_TEXT[parsed.name] ?? parsed.name;
      } catch {}
    }
  }
  if (e?.code === "ACTION_REJECTED") return "Транзакция отклонена в MetaMask";
  return e?.shortMessage ?? e?.message ?? String(e);
}

async function send(label, fn) {
  try {
    log(`${label}…`);
    const tx = await fn();
    log(`${label}: транзакция ${tx.hash.slice(0, 10)}… отправлена`);
    await tx.wait();
    log(`${label}: готово`, "ok");
    await refresh();
  } catch (e) {
    log(`${label}: ${explainError(e)}`, "err");
  }
}

async function ensureAllowance(amount) {
  const poolAddr = await pool.getAddress();
  if ((await token.allowance(account, poolAddr)) < amount) {
    log("Разрешение пулу списать tUSD (approve)…");
    await (await token.approve(poolAddr, amount)).wait();
  }
}

function stat(label, value) {
  return `<div class="stat"><span>${label}</span><b>${value}</b></div>`;
}

async function refresh() {
  if (!registry) return;
  const [s, p] = await Promise.all([registry.getPoolStats(), pool.poolInfo()]);
  $("stats").innerHTML = [
    stat("Активы пула, tUSD", usd(p.totalAssets)),
    stat("Свободно, tUSD", usd(p.availableLiquidity)),
    stat("В займах, tUSD", usd(p.receivables)),
    stat("Загрузка пула", `${(Number(p.utilizationBps) / 100).toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%`),
    stat("Цена доли", (Number(p.sharePrice) / 1e6).toLocaleString("ru-RU", { minimumFractionDigits: 4 })),
    stat("Займов всего", s.totalLoans),
    stat("Активных", s.activeLoans),
    stat("Погашено", s.repaidLoans),
    stat("В дефолте", s.defaultedLoans),
    stat("Выдано, tUSD", usd(s.totalPrincipalIssued)),
    stat("Возвращено, tUSD", usd(s.totalRepaid)),
    stat("Долг, tUSD", usd(s.outstanding)),
  ].join("");
  if (account) {
    const [bal, shares, maxW] = await Promise.all([
      token.balanceOf(account),
      pool.balanceOf(account),
      pool.maxWithdraw(account),
    ]);
    $("me").innerHTML = [stat("Мой tUSD", usd(bal)), stat("Мои доли pfUSD", usd(shares)), stat("Можно вывести", usd(maxW))].join("");
  }
}

async function connect() {
  if (!window.ethereum) {
    log("MetaMask не найден. Установите расширение и откройте страницу через http(s), не file://", "err");
    return;
  }
  provider = new ethers.BrowserProvider(window.ethereum);
  await provider.send("eth_requestAccounts", []);
  const { chainId } = await provider.getNetwork();
  if (Number(chainId) !== CHAIN_ID) {
    try {
      await provider.send("wallet_switchEthereumChain", [{ chainId: ethers.toQuantity(CHAIN_ID) }]);
      provider = new ethers.BrowserProvider(window.ethereum);
    } catch {
      log(`Переключите MetaMask на сеть с chainId ${CHAIN_ID}`, "err");
      return;
    }
  }
  signer = await provider.getSigner();
  account = await signer.getAddress();
  $("account").textContent = `${account.slice(0, 6)}…${account.slice(-4)}`;
  $("connect").textContent = "Подключено";
  $("connect").disabled = true;
  $("borrower").value ||= account;
  registry = new ethers.Contract(ADDRESSES.registry, REGISTRY_ABI, signer);
  pool = new ethers.Contract(ADDRESSES.pool, POOL_ABI, signer);
  token = new ethers.Contract(ADDRESSES.token, TOKEN_ABI, signer);
  log("Кошелёк подключён", "ok");
  await refresh();
}

const clientHash = () => ethers.id($("clientId").value.trim());

$("connect").onclick = connect;
$("faucet").onclick = () => send("Кран tUSD", () => token.faucet());
$("deposit").onclick = () =>
  send("Депозит", async () => {
    const amount = toUnits($("depositAmount").value);
    await ensureAllowance(amount);
    return pool.deposit(amount, account);
  });
$("withdraw").onclick = () => send("Вывод", () => pool.withdraw(toUnits($("depositAmount").value), account, account));
$("check").onclick = async () => {
  try {
    const ok = await registry.canBorrow(clientHash(), toUnits($("principal").value));
    const st = await registry.getBorrowerState(clientHash());
    log(
      `Клиент ${ok ? "может" : "не может"} получить займ. Открытых займов: ${st.openLoans}, долг: ${usd(st.outstanding)} tUSD`,
      ok ? "ok" : "err",
    );
  } catch (e) {
    log(explainError(e), "err");
  }
};
$("issue").onclick = () =>
  send("Выдача займа", async () => {
    const due = Math.floor(Date.now() / 1000) + Number($("days").value) * 86400;
    return pool.issueLoan(clientHash(), $("borrower").value.trim(), toUnits($("principal").value), due);
  });
$("default").onclick = () => send("Дефолт", () => pool.markDefaulted($("defaultId").value));
$("repay").onclick = () =>
  send("Погашение", async () => {
    const amount = toUnits($("repayAmount").value);
    await ensureAllowance(amount);
    return pool.repay($("repayId").value, amount);
  });
$("history").onclick = async () => {
  try {
    const hash = clientHash();
    const [loans, ids] = await Promise.all([registry.getBorrowerLoans(hash), registry.getBorrowerLoanIds(hash)]);
    $("loans").innerHTML = loans.length
      ? loans
          .map(
            (l, i) => `<tr><td>${ids[i]}</td><td><code>${l.borrower.slice(0, 8)}…</code></td><td>${usd(l.principal)}</td>
              <td>${usd(l.totalDue)}</td><td>${usd(l.repaid)}</td>
              <td>${new Date(Number(l.dueDate) * 1000).toLocaleDateString("ru-RU")}</td><td>${STATUS[Number(l.status)]}</td></tr>`,
          )
          .join("")
      : `<tr><td colspan="7">Займов нет</td></tr>`;
  } catch (e) {
    log(explainError(e), "err");
  }
};

if (!ADDRESSES.registry) log("Заполните адреса контрактов в frontend/config.js после деплоя", "err");
