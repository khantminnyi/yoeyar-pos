import type { DB } from "./db";
import type { PickedOption } from "./shop";

// everything that happened to each table in one shop day, for the owner. made from what the
// order rows already keep (when, who), nothing extra gets written while the shop is busy

export type Step =
  | { at: number; what: "order"; who: string | null; name: string; qty: number; extra: string }
  | { at: number; what: "ready"; who: string | null; name: string; qty: number; took: number }
  | { at: number; what: "served"; who: string | null; name: string; qty: number }
  | { at: number; what: "cancelAsk"; who: string | null; name: string; qty: number }
  | { at: number; what: "cancelYes" | "cancelNo"; who: string | null; name: string; qty: number }
  | { at: number; what: "changeAsk" | "changeYes" | "changeNo"; who: string | null; name: string; qty: number; to: string }
  | { at: number; what: "off" | "offUndone" | "counted" | "reopen" | "method" | "empty"; who: string | null; detail: string | null; amount: number }
  | { at: number; what: "paid"; who: string | null; amount: number; method: string | null }
  | { at: number; what: "joined"; who: null };

export type Visit = {
  tabId: number;
  label: string;
  kind: "table" | "takeaway";
  part: string | null;
  waiter: string | null;
  openedAt: number;
  closedAt: number | null;
  total: number | null;
  method: string | null;
  steps: Step[];
};

type Row = Record<string, unknown>;

const extraOf = (options: string, note: unknown, parcel: unknown) =>
  [
    ...(JSON.parse(options) as PickedOption[]).filter((o) => !o.isDefault).map((o) => o.name),
    ...(parcel ? ["ပါဆယ်"] : []),
    ...(note ? [note as string] : []),
  ].join("၊ ");

export function dayHistory(d: DB, start: number): Visit[] {
  const end = start + 86400_000;
  // anything open at some point that day, including one left open from the day before
  const tabs = d
    .prepare(
      `select b.id, b.part, b.opened_at, b.closed_at, b.total, b.pay_method, t.label, t.kind, w.name waiter, c.name closer
       from tabs b join tables t on t.id = b.table_id
       left join staff w on w.id = b.waiter_id left join staff c on c.id = b.closed_by
       where b.opened_at < ? and (b.closed_at is null or b.closed_at >= ?)
       order by b.opened_at desc`,
    )
    .all(end, start) as Row[];
  if (!tabs.length) return [];
  const ids = tabs.map((t) => t.id as number).join(",");

  const lines = d
    .prepare(
      `select l.*, w.name waiter, r.name readier, s.name server from lines l
       left join staff w on w.id = l.waiter_id left join staff r on r.id = l.ready_by left join staff s on s.id = l.served_by
       where l.tab_id in (${ids}) order by l.created_at, l.rowid`,
    )
    .all() as Row[];
  const cancels = d
    .prepare(
      `select c.*, l.tab_id, l.name, a.name asker, x.name decider from cancels c join lines l on l.id = c.line_id
       left join staff a on a.id = c.asked_by left join staff x on x.id = c.decided_by
       where l.tab_id in (${ids}) and c.why is null`,
    )
    .all() as Row[];
  // a cancel the till answered is in the cancels already, and a take off is in both, so only this list's own kinds
  const log = d
    .prepare(
      `select g.*, s.name who from bill_log g left join staff s on s.id = g.by
       where g.tab_id in (${ids}) and g.what in ('off','off_undone','counted','reopen','method','empty')`,
    )
    .all() as Row[];

  const steps = new Map<number, Step[]>(tabs.map((t) => [t.id as number, []]));
  // a portion marked ready on its own is still part of what was ordered in one go
  const ordered = new Map<string, Row & { total: number }>();
  for (const l of lines) {
    const root = (l.split_from as string) ?? (l.id as string);
    const had = ordered.get(root);
    if (had) had.total += l.qty as number;
    else ordered.set(root, { ...l, total: l.qty as number });
  }
  const cancelled = new Map<string, number>();
  for (const c of cancels) if (c.status === "accepted") cancelled.set(c.line_id as string, (cancelled.get(c.line_id as string) ?? 0) + (c.qty as number));

  const swapped = new Set(lines.filter((l) => l.changed_from).map((l) => l.id));
  for (const [root, o] of ordered) {
    // nobody ordered it twice, the change below tells what happened
    if (swapped.has(root)) continue;
    steps.get(o.tab_id as number)!.push({
      at: o.created_at as number,
      what: "order",
      who: (o.waiter as string) ?? null,
      name: o.name as string,
      // accepted cancels never took anything off qty, so this is what was asked for
      qty: o.total,
      extra: extraOf(o.options as string, o.note, o.parcel),
    });
  }
  for (const l of lines) {
    const s = steps.get(l.tab_id as number)!;
    const qty = (l.qty as number) - (cancelled.get(l.id as string) ?? 0);
    // a line cancelled after it was ready has nothing left to show as ready
    if (l.ready_at && qty > 0 && l.station !== "self")
      s.push({
        at: l.ready_at as number,
        what: "ready",
        who: (l.readier as string) ?? null,
        name: l.name as string,
        qty,
        took: Math.round(((l.ready_at as number) - (l.created_at as number)) / 60_000),
      });
    if (l.served_at) s.push({ at: l.served_at as number, what: "served", who: (l.server as string) ?? null, name: l.name as string, qty });
  }
  for (const c of cancels) {
    const s = steps.get(c.tab_id as number)!;
    const base = { name: c.name as string, qty: c.qty as number };
    if (c.new_line) {
      const p = JSON.parse(c.new_line as string) as { qty: number; options: PickedOption[]; note: string | null; parcel: boolean };
      const to = [...(p.qty !== base.qty ? [`×${p.qty}`] : []), extraOf(JSON.stringify(p.options), p.note, p.parcel) || "ပုံမှန်"].join(" ");
      s.push({ at: c.asked_at as number, what: "changeAsk", who: (c.asker as string) ?? null, ...base, to });
      if (c.status !== "pending" && c.decided_at)
        s.push({ at: c.decided_at as number, what: c.status === "accepted" ? "changeYes" : "changeNo", who: (c.decider as string) ?? null, ...base, to });
      continue;
    }
    s.push({ at: c.asked_at as number, what: "cancelAsk", who: (c.asker as string) ?? null, ...base });
    if (c.status !== "pending" && c.decided_at)
      s.push({ at: c.decided_at as number, what: c.status === "accepted" ? "cancelYes" : "cancelNo", who: (c.decider as string) ?? null, ...base });
  }
  const kinds = { off: "off", off_undone: "offUndone", counted: "counted", reopen: "reopen", method: "method", empty: "empty" } as const;
  for (const g of log) {
    steps.get(g.tab_id as number)!.push({
      at: g.at as number,
      what: kinds[g.what as keyof typeof kinds],
      who: (g.who as string) ?? null,
      detail: (g.detail as string) ?? null,
      amount: g.amount as number,
    });
  }
  for (const t of tabs) {
    if (!t.closed_at) continue;
    const s = steps.get(t.id as number)!;
    // no total means it went into another table, nobody paid for this one
    if (t.total === null) s.push({ at: t.closed_at as number, what: "joined", who: null });
    else s.push({ at: t.closed_at as number, what: "paid", who: (t.closer as string) ?? null, amount: t.total as number, method: (t.pay_method as string) ?? null });
  }

  return tabs.map((t) => ({
    tabId: t.id as number,
    label: t.label as string,
    kind: t.kind as "table" | "takeaway",
    part: (t.part as string) ?? null,
    waiter: (t.waiter as string) ?? null,
    openedAt: t.opened_at as number,
    closedAt: (t.closed_at as number) ?? null,
    total: (t.total as number) ?? null,
    method: (t.pay_method as string) ?? null,
    steps: steps.get(t.id as number)!.sort((a, b) => a.at - b.at),
  }));
}
