#!/usr/bin/env bash
# Подготовка новой машины к демонстрации. Запускать из папки склонированного репозитория:
#   git clone https://github.com/apivanushkin/payflow.git && cd payflow && bash scripts/setup-machine.sh
# Ставит Node.js (через nvm, если его нет), зависимости, компилирует контракты, проверяет тесты
# и по желанию настраивает доступ к Sepolia для выгрузки CSV.
set -euo pipefail
cd "$(dirname "$0")/.."

need_node() {
  command -v node >/dev/null || return 0
  [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]
}

if need_node; then
  echo "▶ Устанавливаю Node.js LTS через nvm"
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  [ -s "$NVM_DIR/nvm.sh" ] || curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
  # shellcheck source=/dev/null
  . "$NVM_DIR/nvm.sh"
  nvm install --lts
  nvm use --lts
fi
echo "▶ Node.js $(node -v)"

echo "▶ Устанавливаю зависимости проекта"
npm ci

echo "▶ Компилирую контракты"
npx hardhat build

echo "▶ Проверяю тесты"
npx hardhat test | tail -3

echo
read -r -p "Настроить доступ к Sepolia для выгрузки CSV (нужен приватный ключ тестового кошелька)? [y/N] " answer
if [[ "$answer" =~ ^[YyДд] ]]; then
  bash scripts/setup-keystore.sh
fi

cat <<'MSG'

Готово. Команды для демонстрации:
  bash scripts/demo-tests.sh     — 50 автотестов
  bash scripts/demo-console.sh   — сквозной сценарий в консоли
  bash scripts/demo-export.sh    — выгрузка истории из Sepolia в CSV
  Сайт: https://apivanushkin.github.io/payflow/ (MetaMask: импортируйте кошелёк по 12 словам)
MSG
