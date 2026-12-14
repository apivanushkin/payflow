// Выгрузка истории операций реестра в CSV (US-09).
// Запуск: npx hardhat run scripts/export-events.ts --network sepolia
// Адрес берётся из ignition/deployments/chain-<id>/deployed_addresses.json или из REGISTRY_ADDRESS.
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

const registry = await ethers.getContractAt("LoanRegistry", address);
const out = `loan-history-chain-${chainId}.csv`;
const n = await exportRegistryEvents(registry, out);
console.log(`Выгружено событий: ${n} → ${out}`);
