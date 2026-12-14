#!/usr/bin/env bash
# Демонстрация: выгрузка истории займов из Sepolia в CSV (для инвестора или аудитора).
# Нужен настроенный доступ к Sepolia (bash scripts/setup-keystore.sh) — Hardhat спросит пароль хранилища.
# Запуск: bash scripts/demo-export.sh
set -euo pipefail
cd "$(dirname "$0")/.."
npx hardhat run scripts/export-events.ts --network sepolia
echo "Файл: $(pwd)/loan-history-chain-11155111.csv"
