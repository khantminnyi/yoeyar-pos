import type { DB } from "./db";
import type { Me } from "./auth";
import { getSettings } from "./settings";
import type { Settings } from "./settings-shape";
import { paidSince, tab, type Line } from "./views";

export type Receipt = {
  tabId: number;
  label: string;
  kind: "table" | "takeaway";
  lines: Line[];
  total: number;
  // null while the bill is still open
  paid: { method: string; at: number; by: string | null } | null;
  openedAt: number;
  settings: Settings;
};

export type ReceiptResult = { receipt: Receipt } | { error: "not_found" | "not_allowed" };

const total = (lines: Line[]) => lines.filter((l) => l.status !== "cancelled").reduce((s, l) => s + l.unitPrice * l.qty, 0);

export function receiptFor(d: DB, tabId: number, who: Pick<Me, "role" | "canClose">): ReceiptResult {
  // the counters only see their own tickets
  if (who.role === "food" || who.role === "drink") return { error: "not_allowed" };
  const settings = getSettings(d);
  const open = tab(d, tabId);
  if (open) {
    const lines = open.lines.filter((l) => l.status !== "cancelled");
    return {
      receipt: { tabId, label: open.label, kind: open.kind, lines, total: total(lines), paid: null, openedAt: open.openedAt, settings },
    };
  }
  const row = d.prepare("select closed_at, opened_at, status from tabs where id = ?").get(tabId) as
    | { closed_at: number | null; opened_at: number; status: string }
    | undefined;
  if (!row || row.status !== "closed" || row.closed_at === null) return { error: "not_found" };
  if (!who.canClose) return { error: "not_allowed" };
  const p = paidSince(d, row.closed_at).find((x) => x.tabId === tabId);
  if (!p) return { error: "not_found" };
  return {
    receipt: {
      tabId,
      label: p.label,
      kind: p.kind,
      lines: p.lines,
      total: p.total,
      paid: { method: p.method, at: p.closedAt, by: p.closedBy },
      openedAt: row.opened_at,
      settings,
    },
  };
}
