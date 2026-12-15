#!/usr/bin/env bash
# Демонстрация: сквозной сценарий в консоли — инвестор → займ → отказ во втором займе → погашение → доход.
# Выполняется на локальном блокчейне, сеть и кошелёк не нужны.
# Запуск: bash scripts/demo-console.sh
set -euo pipefail
cd "$(dirname "$0")/.."
npx hardhat run scripts/demo.ts
#rm -f loan-history-demo.csv
