import type { DB } from "./db";
import { billTotal, dayStart, logBill, ShopError, type BillEvent } from "./shop";
import { tx } from "./db";
import { kyat, LATE, tableName } from "./my";
import { billLinesOf, type Line } from "./views";

export const DAY = 86400_000;
const HOUR = 3600_000;
// same offset shop.ts uses for the 5am cut, no daylight saving
const YANGON = 6.5 * HOUR;

type Row = Record<string, unknown>;

export type Bill = {
  id: number;
  at: number;
  total: number;
  method: string;
  cash: boolean;
  label: string;
  kind: "table" | "takeaway";
  closer: string | null;
  waiter: string | null;
};

export type Move = { id: number; amount: number; out: boolean; note: string; by: string | null; at: number; removedAt: number | null; removedBy: string | null };
export type MethodSum = { name: string; cash: boolean; n: number; sum: number };
export type DayRow = {
  openingCash: number | null;
  openingBy: string | null;
  countedCash: number | null;
  expectedCash: number | null;
  note: string | null;
  closedBy: string | null;
  closedAt: number | null;
};

const num = (v: unknown) => (v as number | null) ?? 0;

function amount(n: unknown, max = 1_000_000_000) {
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > max) throw new ShopError("bad_amount", "bad amount");
  return n;
}

export function bills(d: DB, from: number, to: number): Bill[] {
  const rows = d
    .prepare(
      `select b.id, b.closed_at, b.total, coalesce(b.pay_method, '') method, coalesce(m.cash, 0) cash,
         t.label || coalesce(b.part, '') label, t.kind, c.name closer, w.name waiter
       from tabs b join tables t on t.id = b.table_id
       left join pay_methods m on m.id = b.pay_method_id
       left join staff c on c.id = b.closed_by left join staff w on w.id = b.waiter_id
       where b.status = 'closed' and b.total > 0 and b.closed_at >= ? and b.closed_at < ?
       order by b.closed_at`,
    )
    .all(from, to) as Row[];
  return rows.map((r) => ({
    id: r.id as number,
    at: r.closed_at as number,
    total: r.total as number,
    method: r.method as string,
    cash: r.cash === 1,
    label: r.label as string,
    kind: r.kind as "table" | "takeaway",
    closer: (r.closer as string) ?? null,
    waiter: (r.waiter as string) ?? null,
  }));
}

export function moves(d: DB, from: number, to: number): Move[] {
  const rows = d
    .prepare(
      `select c.id, c.amount, c.out, c.note, c.at, c.removed_at, s.name by_name, r.name removed_name from cash_moves c
       left join staff s on s.id = c."by" left join staff r on r.id = c.removed_by where c.at >= ? and c.at < ? order by c.at`,
    )
    .all(from, to) as Row[];
  return rows.map((r) => ({
    id: r.id as number,
    amount: r.amount as number,
    out: r.out === 1,
    note: r.note as string,
    by: (r.by_name as string) ?? null,
    at: r.at as number,
    removedAt: (r.removed_at as number) ?? null,
    removedBy: (r.removed_name as string) ?? null,
  }));
}

export function methodSums(list: Bill[]): MethodSum[] {
  const by = new Map<string, MethodSum>();
  for (const b of list) {
    const had = by.get(b.method) ?? { name: b.method, cash: b.cash, n: 0, sum: 0 };
    by.set(b.method, { ...had, n: had.n + 1, sum: had.sum + b.total });
  }
  return [...by.values()].sort((a, b) => b.sum - a.sum);
}

// float + cash bills + money put in - money taken out. removed moves don't count
export function expectedFrom(opening: number | null, list: Bill[], mv: Move[]) {
  const cash = list.reduce((s, b) => s + (b.cash ? b.total : 0), 0);
  const live = mv.filter((m) => m.removedAt === null);
  const ins = live.reduce((s, m) => s + (m.out ? 0 : m.amount), 0);
  const outs = live.reduce((s, m) => s + (m.out ? m.amount : 0), 0);
  return { cash, ins, outs, expected: (opening ?? 0) + cash + ins - outs };
}

function dayRow(d: DB, start: number): DayRow | null {
  const r = d
    .prepare(
      `select y.opening_cash, y.counted_cash, y.expected_cash, y.note, y.closed_at, s.name closer, o.name opener
       from days y left join staff s on s.id = y.closed_by left join staff o on o.id = y.opening_by where y.start = ?`,
    )
    .get(start) as Row | undefined;
  if (!r) return null;
  return {
    openingCash: (r.opening_cash as number) ?? null,
    openingBy: (r.opener as string) ?? null,
    countedCash: (r.counted_cash as number) ?? null,
    expectedCash: (r.expected_cash as number) ?? null,
    note: (r.note as string) ?? null,
    closedBy: (r.closer as string) ?? null,
    closedAt: (r.closed_at as number) ?? null,
  };
}

export type Summary = {
  start: number;
  bills: Bill[];
  total: number;
  methods: MethodSum[];
  moves: Move[];
  day: DayRow | null;
  cashBills: number;
  ins: number;
  outs: number;
  expected: number;
  // counted minus expected at the moment of closing, null while open
  overShort: number | null;
  // cash that came or went after the count: expected now minus expected then
  changedSince: number;
};

export function summary(d: DB, start: number): Summary {
  const list = bills(d, start, start + DAY);
  const mv = moves(d, start, start + DAY);
  const day = dayRow(d, start);
  const e = expectedFrom(day?.openingCash ?? null, list, mv);
  const closed = day?.closedAt != null;
  return {
    start,
    bills: list,
    total: list.reduce((s, b) => s + b.total, 0),
    methods: methodSums(list),
    moves: mv,
    day,
    cashBills: e.cash,
    ins: e.ins,
    outs: e.outs,
    expected: e.expected,
    overShort: closed && day.countedCash !== null ? day.countedCash - num(day.expectedCash) : null,
    changedSince: closed ? e.expected - num(day.expectedCash) : 0,
  };
}

export type OpenTab = { id: number; label: string; kind: "table" | "takeaway"; total: number };

export function openMoney(d: DB): OpenTab[] {
  const rows = d
    .prepare(
      `select b.id, t.label || coalesce(b.part, '') label, t.kind from tabs b join tables t on t.id = b.table_id
       where b.status = 'open' order by t.sort, b.id`,
    )
    .all() as Row[];
  return rows
    .map((r) => ({ id: r.id as number, label: r.label as string, kind: r.kind as "table" | "takeaway", total: billTotal(d, r.id as number) }))
    .filter((t) => t.total > 0);
}

export function today(d: DB, now = Date.now()) {
  const start = dayStart(now);
  return { ...summary(d, start), open: openMoney(d), lastCount: lastCount(d, start), missed: missed(d, start) };
}

// last night's close that nobody did. it can still be counted in the morning while the drawer is as they left it:
// no opening cash saved for today, nothing paid in cash, nothing put in or taken out
export function missed(d: DB, today: number) {
  const last = d
    .prepare(
      `select max(at) at from (
         select max(closed_at) at from tabs where status = 'closed' and total > 0 and closed_at < ?
         union all select max(at) from cash_moves where removed_at is null and at < ?
       )`,
    )
    .get(today, today) as Row;
  if (last.at === null) return null;
  const start = dayStart(last.at as number);
  const saved = d.prepare("select start from days where start > ? and start < ? and opening_cash is not null limit 1").get(start, today);
  // someone opened the drawer on a later day, so it isn't that night's money any more
  if (saved || dayRow(d, start)?.closedAt != null || (dayRow(d, today)?.openingCash ?? null) !== null) return null;
  const touched = bills(d, today, today + DAY).some((b) => b.cash) || moves(d, today, today + DAY).some((m) => m.removedAt === null);
  const s = summary(d, start);
  return { start, openingCash: s.day?.openingCash ?? null, expected: s.expected, touched };
}

// what was counted the last time the shop closed up. nothing if a working day since then was never counted,
// an older number would only confuse
export function lastCount(d: DB, start: number): number | null {
  const r = d.prepare("select start, counted_cash from days where start < ? order by start desc limit 1").get(start) as Row | undefined;
  if (!r || r.counted_cash === null) return null;
  if (d.prepare("select 1 from tabs where status = 'closed' and total > 0 and closed_at >= ? and closed_at < ?").get((r.start as number) + DAY, start)) return null;
  return r.counted_cash as number;
}

// the first one of the day is free unless it isn't what was left in the drawer. after that every change leaves a trace,
// a smaller float would hide missing cash
export function setOpening(d: DB, cash: unknown, by: number, now = Date.now()) {
  const n = amount(cash);
  tx(d, () => {
    const start = dayStart(now);
    const day = dayRow(d, start);
    if (day?.closedAt != null) throw new ShopError("day_closed", "day is closed");
    const old = day?.openingCash ?? null;
    if (old !== null) {
      if (old !== n) logBill(d, "float", null, by, n, `${kyat(old)} → ${kyat(n)}`, now);
    } else {
      const left = lastCount(d, start);
      if (left !== null && left !== n) logBill(d, "float", null, by, n, `ပိတ်တုန်းက ရေတွက်တာ ${kyat(left)} → ${kyat(n)}`, now);
    }
    d.prepare("insert into days (start) values (?) on conflict(start) do nothing").run(start);
    d.prepare("update days set opening_cash = ? where start = ?").run(n, start);
    if (old === null) d.prepare("update days set opening_by = ? where start = ?").run(by, start);
  });
}

export function addMove(d: DB, m: { amount: unknown; out: unknown; note: unknown }, by: number, now = Date.now()) {
  const n = amount(m.amount);
  if (n < 1) throw new ShopError("bad_amount", "bad amount");
  const note = typeof m.note === "string" ? m.note.trim() : "";
  if (!note || note.length > 80) throw new ShopError("bad_note", "note needed");
  if (typeof m.out !== "boolean") throw new ShopError("bad_move", "bad move");
  tx(d, () => {
    if (dayRow(d, dayStart(now))?.closedAt != null) throw new ShopError("day_closed", "day is closed");
    d.prepare('insert into cash_moves (amount, out, note, "by", at) values (?, ?, ?, ?, ?)').run(n, m.out ? 1 : 0, note, by, now);
  });
}

export function removeMove(d: DB, id: unknown, by: number, now = Date.now()) {
  if (typeof id !== "number" || !Number.isInteger(id)) throw new ShopError("no_move", "no such move");
  tx(d, () => {
    const start = dayStart(now);
    if (dayRow(d, start)?.closedAt != null) throw new ShopError("day_closed", "day is closed");
    const r = d.prepare("update cash_moves set removed_at = ?, removed_by = ? where id = ? and removed_at is null and at >= ? and at < ?").run(now, by, id, start, start + DAY);
    if (r.changes === 0) throw new ShopError("no_move", "no such move");
  });
}

// today, or the day before if it was forgotten, see missed()
export function closeDay(d: DB, start: unknown, counted: unknown, note: unknown, by: number, now = Date.now()) {
  if (typeof start !== "number" || !Number.isInteger(start) || dayStart(start) !== start || start > now) throw new ShopError("bad_day", "bad day");
  const n = amount(counted);
  const text = typeof note === "string" && note.trim() ? note.trim().slice(0, 200) : null;
  return tx(d, () => {
    if (dayRow(d, start)?.closedAt != null) throw new ShopError("day_closed", "day is closed");
    const today = dayStart(now);
    if (start !== today) {
      const m = missed(d, today);
      if (m?.start !== start) throw new ShopError("too_late", "the drawer has moved on");
      if (m.touched) throw new ShopError("cash_today", "cash already came or went today");
    }
    d.prepare("insert into days (start) values (?) on conflict(start) do nothing").run(start);
    const expected = summary(d, start).expected;
    d.prepare("update days set counted_cash = ?, expected_cash = ?, note = ?, closed_by = ?, closed_at = ? where start = ?").run(
      n,
      expected,
      text,
      by,
      now,
      start,
    );
    return { expected, overShort: n - expected };
  });
}

// the owner only. the opening cash stays, the count goes. an older day can't be closed again once
// the drawer is in use, so it would lose its count for good
export function reopenDay(d: DB, start: unknown, now = Date.now()) {
  if (typeof start !== "number" || !Number.isInteger(start) || dayStart(start) !== start) throw new ShopError("bad_day", "bad day");
  if (start !== dayStart(now)) throw new ShopError("too_old", "not today");
  tx(d, () => {
    if (dayRow(d, start)?.closedAt == null) throw new ShopError("not_closed", "day is not closed");
    d.prepare("update days set counted_cash = null, expected_cash = null, note = null, closed_by = null, closed_at = null where start = ?").run(
      start,
    );
  });
}

export const ITEMS_ALL = 1000;
export type ItemSum = { name: string; qty: number; money: number };

// accepted cancels come off the qty, same as billTotal. four samosas are one plate here, or they'd top the list every day
export function topItems(d: DB, from: number, to: number, limit: number): ItemSum[] {
  const rows = d
    .prepare(
      `select name, max(1, cast(round(sum(q * 1.0 / max(pieces, 1))) as integer)) qty, sum(q * unit_price) money from (
         select l.name, l.unit_price, l.pieces,
           l.qty - coalesce((select sum(qty) from cancels where line_id = l.id and status = 'accepted'), 0) q
         from lines l join tabs b on b.id = l.tab_id
         where b.status = 'closed' and b.total > 0 and b.closed_at >= ? and b.closed_at < ? and l.status != 'cancelled'
       ) group by name having sum(q) > 0 order by qty desc, money desc, name limit ?`,
    )
    .all(from, to, limit) as Row[];
  return rows.map((r) => ({ name: r.name as string, qty: r.qty as number, money: r.money as number }));
}

export function byWaiter(list: Bill[]) {
  const by = new Map<string, { name: string | null; n: number; sum: number }>();
  for (const b of list) {
    const key = b.waiter ?? "";
    const had = by.get(key) ?? { name: b.waiter, n: 0, sum: 0 };
    by.set(key, { ...had, n: had.n + 1, sum: had.sum + b.total });
  }
  return [...by.values()].sort((a, b) => b.sum - a.sum);
}

const mid = (list: number[]) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

export type PersonDay = { start: number; qty: number; money: number; served: number; made: number };
export type Person = {
  id: number;
  name: string;
  role: string;
  // orders they sent that got paid
  tabs: number;
  qty: number;
  money: number;
  // carried to the table, and how long it had been ready
  served: number;
  carry: number | null;
  // made at a counter, how long it took and how many ran late
  made: number;
  make: number | null;
  late: number;
  cancelled: number;
  days: PersonDay[];
  items: { name: string; qty: number }[];
};
export type Dish = { name: string; qty: number; money: number; make: number | null };

// who did what and how long it took. the times are the middle one, not the average: a plate someone
// forgot to tick until closing would make everybody look slow
export function staffStats(d: DB, from: number, to: number) {
  const staff = new Map((d.prepare("select id, name, role from staff").all() as { id: number; name: string; role: string }[]).map((s) => [s.id, s]));
  type Work = Omit<Person, "tabs" | "carry" | "make" | "days" | "items"> & { tabs: Set<number>; carry: number[]; make: number[]; days: Map<number, PersonDay>; items: Map<string, number> };
  const people = new Map<number, Work>();
  const of = (id: unknown) => {
    const s = staff.get(id as number);
    if (!s) return null;
    let p = people.get(s.id);
    if (!p) people.set(s.id, (p = { ...s, tabs: new Set(), qty: 0, money: 0, served: 0, carry: [], made: 0, make: [], late: 0, cancelled: 0, days: new Map(), items: new Map() }));
    return p;
  };
  const dayOf = (p: Work, at: number) => {
    const start = dayStart(at);
    let x = p.days.get(start);
    if (!x) p.days.set(start, (x = { start, qty: 0, money: 0, served: 0, made: 0 }));
    return x;
  };
  const live = "l.qty - coalesce((select sum(qty) from cancels where line_id = l.id and status = 'accepted'), 0)";

  const dishes = new Map<string, { qty: number; money: number; make: number[] }>();
  const dish = (name: string) => {
    let x = dishes.get(name);
    if (!x) dishes.set(name, (x = { qty: 0, money: 0, make: [] }));
    return x;
  };

  const sold = d
    .prepare(
      `select l.name, l.waiter_id, l.changed_from, l.tab_id, b.closed_at, l.unit_price * (${live}) money, (${live}) * 1.0 / max(l.pieces, 1) qty
       from tabs b join lines l on l.tab_id = b.id
       where b.status = 'closed' and b.total > 0 and b.closed_at >= ? and b.closed_at < ? and l.status != 'cancelled'`,
    )
    .all(from, to) as { name: string; waiter_id: number; changed_from: string | null; tab_id: number; closed_at: number; money: number; qty: number }[];
  const origin = d.prepare("select waiter_id, changed_from from lines where id = ?");
  for (const r of sold) {
    const x = dish(r.name);
    x.qty += r.qty;
    x.money += r.money;
    // whoever fixes a choice later didn't make the sale
    let first: { waiter_id: number; changed_from: string | null } = r;
    while (first.changed_from) first = origin.get(first.changed_from) as typeof first;
    const p = of(first.waiter_id);
    if (!p) continue;
    p.tabs.add(r.tab_id);
    p.qty += r.qty;
    p.money += r.money;
    p.items.set(r.name, (p.items.get(r.name) ?? 0) + r.qty);
    const day = dayOf(p, r.closed_at);
    day.qty += r.qty;
    day.money += r.money;
  }

  const worked = d
    .prepare(
      `select l.name, l.created_at, l.ready_at, l.ready_by, l.served_at, l.served_by, l.station = 'self' self,
         case when l.pieces > 0 then 1 else l.qty - coalesce((select sum(qty) from cancels where line_id = l.id and status = 'accepted' and why is null and decided_at <= l.ready_at), 0) end qty
       from lines l where l.ready_at >= ? and l.ready_at < ? and +l.status in ('ready', 'served')`,
    )
    .all(from, to) as { name: string; created_at: number; ready_at: number; ready_by: number | null; served_at: number | null; served_by: number | null; self: number; qty: number }[];
  for (const r of worked) {
    const took = Math.max(0, r.ready_at - r.created_at);
    // what the waiter picks up themselves is ready the moment it's sent, so it says nothing about speed
    if (!r.self) dish(r.name).make.push(took);
    const cook = r.self ? null : of(r.ready_by);
    if (cook) {
      cook.made += r.qty;
      cook.make.push(took);
      if (took >= LATE.kitchen * 60_000) cook.late += r.qty;
      dayOf(cook, r.ready_at).made += r.qty;
    }
    const w = r.served_at ? of(r.served_by) : null;
    if (w) {
      w.served += r.qty;
      if (!r.self) w.carry.push(Math.max(0, r.served_at! - r.ready_at));
      dayOf(w, r.served_at!).served += r.qty;
    }
  }

  // asked to cancel and got it. pieces not used and swapped dishes aren't cancels
  const gone = d
    .prepare("select asked_by, count(*) n from cancels where status = 'accepted' and why is null and new_line is null and decided_at >= ? and decided_at < ? group by asked_by")
    .all(from, to) as { asked_by: number; n: number }[];
  for (const g of gone) {
    const p = of(g.asked_by);
    if (p) p.cancelled = g.n;
  }

  const sat = d
    .prepare("select b.closed_at - b.opened_at t from tabs b join tables t on t.id = b.table_id where t.kind = 'table' and b.status = 'closed' and b.total > 0 and b.closed_at >= ? and b.closed_at < ?")
    .all(from, to) as { t: number }[];
  const list = bills(d, from, to);

  return {
    people: [...people.values()]
      .map((p): Person => ({
        ...p,
        tabs: p.tabs.size,
        qty: Math.round(p.qty),
        carry: mid(p.carry),
        make: mid(p.make),
        days: [...p.days.values()].map((x) => ({ ...x, qty: Math.round(x.qty) })).sort((a, b) => b.start - a.start),
        items: [...p.items].map(([name, qty]) => ({ name, qty: Math.round(qty) })).filter((i) => i.qty > 0).sort((a, b) => b.qty - a.qty).slice(0, 10),
      }))
      .sort((a, b) => b.money - a.money || b.made - a.made || b.served - a.served),
    dishes: [...dishes].map(([name, x]): Dish => ({ name, qty: Math.round(x.qty), money: x.money, make: mid(x.make) })).sort((a, b) => b.qty - a.qty),
    hours: byHour(list),
    sat: mid(sat.map((x) => x.t)),
    perBill: list.length ? Math.round(list.reduce((s, b) => s + b.total, 0) / list.length) : 0,
  };
}

// hour of the Yangon clock, 0 to 23
export const hourOf = (ms: number) => Math.floor(((ms + YANGON) % DAY) / HOUR);

export function byHour(list: Bill[]) {
  const hours = new Map<number, { hour: number; n: number; sum: number }>();
  for (const b of list) {
    const h = hourOf(b.at);
    const had = hours.get(h) ?? { hour: h, n: 0, sum: 0 };
    hours.set(h, { ...had, n: had.n + 1, sum: had.sum + b.total });
  }
  // the shop day starts at 5, so 0 to 4 are the end of the night and sort last
  return [...hours.values()].sort((a, b) => ((a.hour + 19) % 24) - ((b.hour + 19) % 24));
}

export type LogEntry = {
  id: number;
  at: number;
  what: BillEvent;
  // null when it's about the drawer and not a bill
  tabId: number | null;
  label: string | null;
  kind: "table" | "takeaway" | null;
  by: string | null;
  amount: number;
  detail: string | null;
};

// things done to bills after the fact, by when it was done and not when the bill was paid
export function billLog(d: DB, from: number, to: number): LogEntry[] {
  const rows = d
    .prepare(
      `select g.id, g.at, g.what, g.tab_id, g.amount, g.detail, t.label || coalesce(b.part, '') label, t.kind, s.name by_name
       from bill_log g left join tabs b on b.id = g.tab_id left join tables t on t.id = b.table_id left join staff s on s.id = g."by"
       where g.at >= ? and g.at < ? order by g.at, g.id`,
    )
    .all(from, to) as Row[];
  return rows.map((r) => ({
    id: r.id as number,
    at: r.at as number,
    what: r.what as LogEntry["what"],
    tabId: (r.tab_id as number) ?? null,
    label: (r.label as string) ?? null,
    kind: (r.kind as LogEntry["kind"]) ?? null,
    by: (r.by_name as string) ?? null,
    amount: r.amount as number,
    detail: (r.detail as string) ?? null,
  }));
}

// taken off minus the ones put back. cancelled and empty ones never made it onto a paid bill, so they stay out of the sum
export function logTotals(log: LogEntry[]) {
  let offN = 0;
  let offSum = 0;
  for (const e of log) {
    if (e.what === "off") {
      offN++;
      offSum += e.amount;
    } else if (e.what === "off_undone") {
      offN--;
      offSum -= e.amount;
    }
  }
  return { n: log.length, offN, offSum };
}

// the lines of one paid bill, loaded when someone opens it
export function billLines(d: DB, tabId: number): Line[] | null {
  if (!d.prepare("select 1 from tabs where id = ? and status = 'closed' and total > 0").get(tabId)) return null;
  return billLinesOf(d, tabId);
}

export function dayDetail(d: DB, start: number, now = Date.now()) {
  const s = summary(d, start);
  const log = billLog(d, start, start + DAY);
  return { ...s, items: topItems(d, start, start + DAY, 10), waiters: byWaiter(s.bills), hours: byHour(s.bills), log, logTotals: logTotals(log), canReopen: start === dayStart(now), past: start < dayStart(now) };
}

export type DayLine = {
  start: number;
  total: number;
  n: number;
  methods: MethodSum[];
  closed: boolean;
  // over and nobody counted it
  missed: boolean;
  overShort: number | null;
  changedSince: number;
};

function dayLines(d: DB, from: number, to: number, now: number): DayLine[] {
  const list = bills(d, from, to);
  const mv = moves(d, from, to);
  const rows = d.prepare("select start from days where start >= ? and start < ?").all(from, to) as Row[];
  const starts = new Set<number>(rows.map((r) => r.start as number));
  for (const b of list) starts.add(dayStart(b.at));
  for (const m of mv) starts.add(dayStart(m.at));
  return [...starts]
    .sort((a, b) => b - a)
    .map((start) => {
      const mine = list.filter((b) => b.at >= start && b.at < start + DAY);
      const day = dayRow(d, start);
      const e = expectedFrom(day?.openingCash ?? null, mine, mv.filter((m) => m.at >= start && m.at < start + DAY));
      const closed = day?.closedAt != null;
      return {
        start,
        total: mine.reduce((s, b) => s + b.total, 0),
        n: mine.length,
        methods: methodSums(mine),
        closed,
        missed: !closed && start < dayStart(now),
        overShort: closed && day.countedCash !== null ? day.countedCash - num(day.expectedCash) : null,
        changedSince: closed ? e.expected - num(day.expectedCash) : 0,
      };
    });
}

// "2026-12-27" from a date box to the start of that shop day
export function dayOf(v: unknown): number | null {
  if (typeof v !== "string" || !/^20\d\d-\d\d-\d\d$/.test(v)) return null;
  const ms = Date.parse(`${v}T05:00:00+06:30`);
  return Number.isNaN(ms) || ymd(ms) !== v ? null : ms;
}

export function rangeBounds(key: unknown, now = Date.now()): { from: number; to: number } | null {
  const today = dayStart(now);
  if (key === "today") return { from: today, to: today + DAY };
  if (key === "yesterday") return { from: today - DAY, to: today };
  if (key === "lastweek") return rangeBounds("week", now - 7 * DAY);
  if (key === "week") {
    // monday first. 1 Jan 1970 was a thursday
    const sinceMonday = (Math.floor((today + YANGON) / DAY) + 3) % 7;
    const from = today - sinceMonday * DAY;
    return { from, to: from + 7 * DAY };
  }
  const monthStart = (y: number, m: number) => Date.UTC(y, m, 1) - YANGON + 5 * HOUR;
  if (key === "month") {
    const local = new Date(today + YANGON);
    return { from: monthStart(local.getUTCFullYear(), local.getUTCMonth()), to: monthStart(local.getUTCFullYear(), local.getUTCMonth() + 1) };
  }
  const m = typeof key === "string" ? /^(\d{4})-(\d{2})$/.exec(key) : null;
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  if (y < 2000 || y > 2100 || mo < 0 || mo > 11) return null;
  return { from: monthStart(y, mo), to: monthStart(y, mo + 1) };
}

export function range(d: DB, from: number, to: number, now = Date.now()) {
  const list = bills(d, from, to);
  const total = list.reduce((s, b) => s + b.total, 0);
  // days off don't drag the average down
  const dayCount = new Set(list.map((b) => dayStart(b.at))).size;
  return {
    from,
    to,
    total,
    n: list.length,
    dayCount,
    average: dayCount ? Math.round(total / dayCount) : 0,
    methods: methodSums(list),
    items: topItems(d, from, to, 15),
    days: dayLines(d, from, to, now),
  };
}

// excel and sheets run a cell that starts with these as a formula
export function cell(v: string | number) {
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export const ymd = (ms: number) => new Date(ms + YANGON).toISOString().slice(0, 10);
const hm = (ms: number) => new Date(ms + YANGON).toISOString().slice(11, 16);

export function csv(d: DB, from: number, to: number) {
  const head =["ရက်စွဲ", "အချိန်", "စားပွဲ", "ကျသင့်ငွေ", "ငွေပေးနည်း", "ရှင်းသူ", "စားပွဲထိုး"];
  const lines = bills(d, from, to).map((b) =>
    [ymd(dayStart(b.at)), hm(b.at), tableName(b.label, b.kind), b.total, b.method, b.closer ?? "", b.waiter ?? ""].map(cell).join(","),
  );
  return "﻿" + [head.map(cell).join(","), ...lines].join("\r\n") + "\r\n";
}

export const csvName = (from: number, to: number) => `yoeyar-${ymd(from)}-${ymd(to - DAY)}.csv`;
