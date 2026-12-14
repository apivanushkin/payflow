#!/usr/bin/env bash
# Настройка доступа к Sepolia на новой машине (нужно только для команд с --network sepolia,
# например выгрузки истории: npx hardhat run scripts/export-events.ts --network sepolia).
# Запуск из папки проекта: bash scripts/setup-keystore.sh
# Секреты вводятся вручную и хранятся в зашифрованном хранилище Hardhat, в репозиторий не попадают.
set -euo pipefail
cd "$(dirname "$0")/.."

RPC_URL="https://ethereum-sepolia-rpc.publicnode.com"

if ! command -v node >/dev/null; then
  echo "Не найден Node.js. Установите его (например, через nvm: nvm install --lts) и запустите скрипт снова." >&2
  exit 1
fi
[ -d node_modules ] || npm install

echo
echo "Шаг 1 из 2. Адрес узла Sepolia."
echo "Hardhat спросит пароль хранилища (при первом запуске — придумайте и запомните),"
echo "затем значение. Вставьте:  $RPC_URL"
echo
npx hardhat keystore set SEPOLIA_RPC_URL --force

echo
echo "Шаг 2 из 2. Приватный ключ тестового кошелька."
echo "MetaMask → меню аккаунта ⋮ → Account details → Private key. Вставьте ключ, когда Hardhat попросит."
echo "Только тестовый кошелёк! Никому не отправляйте ключ."
echo
npx hardhat keystore set SEPOLIA_PRIVATE_KEY --force

echo
echo "Проверка: выгружаю историю займов из Sepolia…"
npx hardhat run scripts/export-events.ts --network sepolia
