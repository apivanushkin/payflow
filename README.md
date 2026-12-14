# PayFlow Chain

Учебный проект: блокчейн-реестр микрозаймов для фрилансеров. Управление проектом — по Agile/Scrum.

- Задание: [agile.md](agile.md) · План: [PLAN.md](PLAN.md) · Отчёт (черновик): [docs/report/report.md](docs/report/report.md)

## Что внутри

| Контракт | Назначение |
|---|---|
| [`LoanRegistry`](contracts/LoanRegistry.sol) | Реестр займов и кредитной истории; правила против двойного кредитования и лимиты долга |
| [`LendingPool`](contracts/LendingPool.sol) | Пул инвесторов (ERC-4626, доли `pfUSD`): выдача займов, погашение заёмщиком, учёт дохода и дефолтов |
| [`TestUSD`](contracts/TestUSD.sol) | Тестовый стейблкоин tUSD (6 знаков, кран) — замена USDC в тестовой сети |

```
contracts/          смарт-контракты (Solidity)
test/               50 тестов (Hardhat, Mocha + ethers)
ignition/modules/   деплой всей системы
scripts/            demo.ts — сквозной сценарий; export-events.ts — история операций в CSV
frontend/           веб-интерфейс (HTML + ethers.js, без сборки)
docs/
  01-project-charter.md, 02-product-backlog.md
  analysis/         A-01…A-08: процессы, экономика, платформа, архитектура, спецификации, прототип
  scrum/            спринты 1–4: планы, ревью, ретроспективы
  report/           отчёт, сценарий видео, тезисы презентации
```

## Запуск локально

Нужен Node.js 22+ (LTS).

```bash
npm install
npx hardhat test                 # 50 тестов
npx hardhat run scripts/demo.ts  # сквозной сценарий: инвестор → займ → отказ во втором займе → погашение → доход
```

## Деплой в Sepolia

> Только тестовые сети и тестовые кошельки. Не используйте ключи от кошельков с реальными средствами.

1. Создайте в MetaMask **отдельный тестовый аккаунт** и получите на него тестовый ETH на кране Sepolia (например, Google Cloud Web3 Faucet или кран Alchemy).
2. Получите бесплатные ключи: RPC-адрес Sepolia (Alchemy или Infura) и API-ключ Etherscan.
3. Сохраните секреты в зашифрованное хранилище Hardhat (в репозиторий они не попадают):
   ```bash
   npx hardhat keystore set SEPOLIA_RPC_URL
   npx hardhat keystore set SEPOLIA_PRIVATE_KEY
   npx hardhat keystore set ETHERSCAN_API_KEY
   ```
4. Разверните и верифицируйте контракты:
   ```bash
   npx hardhat ignition deploy ignition/modules/PayFlow.ts --network sepolia --verify
   ```
   Роль оператора по умолчанию получает тот же аккаунт. Чтобы выдать её другому кошельку, создайте `ignition/parameters.json`
   с содержимым `{ "PayFlowModule": { "operator": "0x…" } }` и добавьте `--parameters ignition/parameters.json`.
5. Адреса появятся в `ignition/deployments/chain-11155111/deployed_addresses.json`. Закоммитьте эту папку, впишите адреса ниже и в `frontend/config.js`.

**Развёрнутые контракты (Sepolia):** _ещё не развёрнуты_

История операций в CSV (для инвестора или аудитора):
```bash
npx hardhat run scripts/export-events.ts --network sepolia
```

## Веб-интерфейс

```bash
npx serve frontend     # или: python3 -m http.server -d frontend 8080
```

Откройте адрес из консоли в браузере с MetaMask. Через `file://` MetaMask не работает, поэтому нужен локальный сервер. Сценарий показа: [docs/report/demo-script.md](docs/report/demo-script.md).

Пошаговый сценарий в Remix (только реестр, без установки): [docs/analysis/A-07-prototype.md](docs/analysis/A-07-prototype.md#3-как-прогнать-сценарий-в-remix-для-команды-и-демо).
