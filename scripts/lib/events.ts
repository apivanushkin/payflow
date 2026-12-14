import { writeFileSync } from "node:fs";

/** Минимальный тип контракта реестра для выгрузки событий (ethers v6). */
type Registry = {
  filters: Record<string, () => unknown>;
  queryFilter: (filter: any, fromBlock?: number, toBlock?: number) => Promise<any[]>;
  runner?: { provider?: { getBlockNumber: () => Promise<number> } | null } | null;
};

// Публичные RPC-узлы ограничивают диапазон блоков в одном запросе eth_getLogs
const BLOCK_RANGE = 40_000;

const COLUMNS = [
  "block",
  "timestamp",
  "tx",
  "event",
  "loanId",
  "borrowerHash",
  "borrower",
  "lender",
  "principal",
  "totalDue",
  "amount",
  "remaining",
  "outstanding",
  "dueDate",
] as const;

const USD = (v: bigint | undefined) => (v === undefined ? "" : (Number(v) / 1e6).toFixed(2));

/**
 * Выгружает все события LoanRegistry в CSV — независимая проверка истории (US-09).
 * Суммы — в USD (6 знаков токена → 2 знака), время — ISO 8601 UTC.
 */
export async function exportRegistryEvents(registry: Registry, outFile: string, fromBlock = 0, confirmations = 0) {
  const names = ["LoanIssued", "LoanRepaid", "LoanClosed", "LoanDefaulted"];
  const head = await registry.runner?.provider?.getBlockNumber();
  const latest = head === undefined ? fromBlock : Math.max(fromBlock, head - confirmations);
  const events: any[] = [];
  for (let from = fromBlock; from <= latest; from += BLOCK_RANGE) {
    const to = Math.min(from + BLOCK_RANGE - 1, latest);
    for (const n of names) events.push(...(await registry.queryFilter(registry.filters[n](), from, to)));
  }
  events.sort((a, b) => a.blockNumber - b.blockNumber || a.index - b.index);

  const blockTime = new Map<number, string>();
  const rows: string[] = [COLUMNS.join(",")];
  for (const e of events) {
    if (!blockTime.has(e.blockNumber)) {
      const block = await e.getBlock();
      blockTime.set(e.blockNumber, new Date(block.timestamp * 1000).toISOString());
    }
    const a = e.args;
    const row: Record<(typeof COLUMNS)[number], string> = {
      block: String(e.blockNumber),
      timestamp: blockTime.get(e.blockNumber)!,
      tx: e.transactionHash,
      event: e.eventName,
      loanId: String(a.loanId),
      borrowerHash: a.borrowerHash ?? "",
      borrower: a.borrower ?? "",
      lender: a.lender ?? "",
      principal: USD(a.principal),
      totalDue: USD(a.totalDue),
      amount: USD(a.amount),
      remaining: USD(a.remaining),
      outstanding: USD(a.outstanding),
      dueDate: a.dueDate === undefined ? "" : new Date(Number(a.dueDate) * 1000).toISOString(),
    };
    rows.push(COLUMNS.map((c) => row[c]).join(","));
  }
  writeFileSync(outFile, rows.join("\n") + "\n");
  return events.length;
}
