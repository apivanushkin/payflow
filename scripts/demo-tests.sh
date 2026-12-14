#!/usr/bin/env bash
# Демонстрация: 50 автотестов бизнес-правил (локальный блокчейн, сеть и кошелёк не нужны).
# Запуск: bash scripts/demo-tests.sh
set -euo pipefail
cd "$(dirname "$0")/.."
npx hardhat test
