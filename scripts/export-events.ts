// Выгрузка истории операций реестра в CSV (US-09).
// Запуск: npx hardhat run scripts/export-events.ts --network sepolia
// Адрес берётся из ignition/deployments/chain-<id>/deployed_addresses.json или из REGISTRY_ADDRESS,
// начальный блок — из журнала деплоя Ignition или из FROM_BLOCK.
import { existsSync, readFileSync } from "node:fs";
import { network } from "hardhat";
import { exportRegistryEvents } from "./lib/events.js";

const { ethers } = await network.create();
const { chainId } = await ethers.provider.getNetwork();

let address = process.env.REGISTRY_ADDRESS;
const deployments = `ignition/deployments/chain-${chainId}/deployed_addresses.json`;
if (!address && existsSync(deployments)) {
  address = JSON.parse(readFileSync(deployments, "utf8"))["PayFlowModule#LoanRegistry"];
}
if (!address) throw new Error(`Не найден адрес реестра: задайте REGISTRY_ADDRESS или задеплойте модуль (${deployments})`);

// Блок деплоя реестра: с него начинаем поиск событий
let fromBlock = Number(process.env.FROM_BLOCK ?? 0);
const journal = `ignition/deployments/chain-${chainId}/journal.jsonl`;
if (!process.env.FROM_BLOCK && !process.env.REGISTRY_ADDRESS && existsSync(journal)) {
  for (const line of readFileSync(journal, "utf8").split("\n")) {
    if (line.includes('"PayFlowModule#LoanRegistry"') && line.includes('"blockNumber"')) {
      fromBlock = JSON.parse(line).receipt?.blockNumber ?? Number(/"blockNumber":(\d+)/.exec(line)![1]);
      break;
    }
  }
}

const registry = await ethers.getContractAt("LoanRegistry", address);
const out = `loan-history-chain-${chainId}.csv`;
// В публичной сети — только подтверждённые блоки: узлы за балансировщиком отстают друг от друга на 1–2 блока
const confirmations = chainId === 31337n ? 0 : 5;
const n = await exportRegistryEvents(registry, out, fromBlock, confirmations);
console.log(`Выгружено событий: ${n} → ${out}`);
