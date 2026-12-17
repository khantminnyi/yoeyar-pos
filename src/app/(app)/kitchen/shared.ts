import type { CancelAsk, KitchenTicket, Line, RecentLine } from "@/lib/views";

export type Kitchen = { tickets: KitchenTicket[]; recent: RecentLine[]; cancels: CancelAsk[]; soldOut: { id: number; name: string }[] };
export type Where = { tableLabel: string; tableKind: "table" | "takeaway" };
export type Mark = (lines: (Line & Where)[], text: string) => void;

export const where = (w: Where) => (w.tableKind === "takeaway" ? `ပါဆယ် ${w.tableLabel}` : `စားပွဲ ${w.tableLabel}`);

// rows are memoised on their data, and the server hands back fresh objects on every refresh
export const same = <T extends object>(a: T, b: T) => a === b || JSON.stringify(a) === JSON.stringify(b);
