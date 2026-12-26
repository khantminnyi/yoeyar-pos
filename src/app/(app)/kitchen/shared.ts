import type { CancelAsk, KitchenTicket, Line, RecentLine } from "@/lib/views";

export type Kitchen = { tickets: KitchenTicket[]; recent: RecentLine[]; cancels: CancelAsk[]; soldOut: { id: number; name: string }[]; slow: number };
export type Where = { tableLabel: string; tableKind: "table" | "takeaway" };
// one: a single portion of the first line, the rest of it stays on the counter
export type Mark = (lines: (Line & Where)[], text: string, one?: boolean) => void;

// what's still to make on each line this tablet has touched, as "id=n,id=n". 0 is done
export const leftOf = (key: string) => new Map(key.split(",").filter(Boolean).map((x) => [x.slice(0, x.lastIndexOf("=")), Number(x.slice(x.lastIndexOf("=") + 1))]));

export const where = (w: Where) => (w.tableKind === "takeaway" ? `ပါဆယ် ${w.tableLabel}` : `စားပွဲ ${w.tableLabel}`);

// rows are memoised on their data, and the server hands back fresh objects on every refresh
export const same = <T extends object>(a: T, b: T) => a === b || JSON.stringify(a) === JSON.stringify(b);
