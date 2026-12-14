# PayFlow Chain

Учебный проект: блокчейн-реестр микрозаймов для фрилансеров. Управление проектом — по Agile/Scrum.

- Задание: [agile.md](agile.md)
- План выполнения: [PLAN.md](PLAN.md)
- Документация: [docs/](docs/) — устав, бэклог, аналитика, Scrum-артефакты

## Структура

```
contracts/          смарт-контракты (Solidity)
test/               тесты (Hardhat, Mocha + ethers)
docs/
  01-project-charter.md
  02-product-backlog.md
  analysis/         A-01…A-07: процессы, экономика, платформа, архитектура, спецификация, прототип
  scrum/            планы и логи спринтов
```

## Запуск

Нужен Node.js 22+ (LTS).

```bash
npm install          # зависимости
npx hardhat build    # компиляция
npx hardhat test     # тесты на локальной сети Hardhat
```

Локальный деплой (проверка, что модуль работает):

```bash
npx hardhat ignition deploy ignition/modules/LoanRegistry.ts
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
4. Разверните и верифицируйте контракт:
   ```bash
   npx hardhat ignition deploy ignition/modules/LoanRegistry.ts --network sepolia --verify
   ```
   Чтобы роль оператора получил другой кошелёк, создайте `ignition/parameters.json`:
   `{ "LoanRegistryModule": { "operator": "0x…" } }` и добавьте `--parameters ignition/parameters.json`.
5. Адрес контракта появится в `ignition/deployments/chain-11155111/deployed_addresses.json`. Закоммитьте эту папку и впишите адрес ниже.

**Развёрнутый контракт (Sepolia):** _ещё не развёрнут_

## Сценарий: выдача и погашение займа

Пошаговый сценарий для Remix и описание ожидаемых результатов: [docs/analysis/A-07-prototype.md](docs/analysis/A-07-prototype.md#3-как-прогнать-сценарий-в-remix-для-команды-и-демо). В Sepolia те же вызовы выполняются через Remix (*Environment → Injected Provider – MetaMask*, *At Address* — адрес контракта) или через вкладку *Write Contract* на Etherscan.
