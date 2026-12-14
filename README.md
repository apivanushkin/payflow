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

Деплой в Sepolia (появится в спринте 2):

```bash
npx hardhat keystore set SEPOLIA_RPC_URL       # RPC-адрес, например от Alchemy или Infura (бесплатный тариф)
npx hardhat keystore set SEPOLIA_PRIVATE_KEY   # ключ ТЕСТОВОГО кошелька, без реальных средств
```

> Только тестовые сети и тестовые кошельки. Не используйте ключи от кошельков с реальными средствами.
