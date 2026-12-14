#!/usr/bin/env bash
# Показ тестов на защите: автотесты по бизнес-правилам + сквозной сценарий в консоли.
# Всё выполняется на локальном блокчейне Hardhat: сеть, кошелёк и ключи не нужны.
# Запуск из папки проекта: npm run show   (или bash scripts/run-tests.sh)
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v node >/dev/null; then
  echo "Не найден Node.js. Установите его (например, через nvm: nvm install --lts) и запустите снова." >&2
  exit 1
fi
[ -d node_modules ] || npm install

echo "════ 1. Автотесты: 50 проверок бизнес-правил ════"
npx hardhat test

echo
echo "════ 2. Сквозной сценарий: инвестор → займ → отказ во втором займе → погашение → доход ════"
npx hardhat run scripts/demo.ts
rm -f loan-history-demo.csv
