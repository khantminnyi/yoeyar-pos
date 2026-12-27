import { tx, type DB } from "./db";
import { DAY, dayOf, ITEMS_ALL, rangeBounds, topItems, ymd, type ItemSum } from "./days";
import { dayStart, ShopError } from "./shop";

type Row = Record<string, unknown>;
export type Kind = "buy" | "use" | "fix";

// 0.1 + 0.2 and friends. two decimals is as fine as anyone weighs
const tidy = (n: number) => Math.round(n * 100) / 100;

function text(v: unknown, max: number, code: string) {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s || s.length > max) throw new ShopError(code, "text needed");
  return s;
}

function amount(v: unknown, zeroOk = false) {
  if (typeof v !== "number" || !Number.isFinite(v) || v > 1_000_000) throw new ShopError("bad_qty", "bad quantity");
  const n = tidy(v);
  if (n < 0 || (n === 0 && !zeroOk)) throw new ShopError("bad_qty", "bad quantity");
  return n;
}

function money(v: unknown) {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 1_000_000_000) throw new ShopError("bad_amount", "bad amount");
  return v;
}

// yesterday's market often gets written down today
function shopDay(v: unknown, now: number) {
  if (v === undefined || v === null) return dayStart(now);
  const day = dayOf(v);
  if (day === null || day > dayStart(now)) throw new ShopError("bad_day", "bad day");
  return day;
}

function item(d: DB, id: unknown) {
  const r = typeof id === "number" ? (d.prepare("select * from stock_items where id = ? and active = 1").get(id) as Row | undefined) : undefined;
  if (!r) throw new ShopError("no_item", "no such item");
  return r;
}

// start from the last recount. something from before it that's only written down now was already in it
const LEFT = `coalesce(f.qty, 0) + coalesce((select sum(case kind when 'use' then -qty else qty end) from stock_moves
  where item_id = i.id and kind != 'fix' and removed_at is null and id > coalesce(f.id, 0) and day >= coalesce(f.day, 0)), 0)`;
const COUNTED = "left join stock_moves f on f.id = (select max(id) from stock_moves where item_id = i.id and kind = 'fix' and removed_at is null)";

export type StockItem = {
  id: number;
  name: string;
  unit: string;
  low: number;
  left: number;
  short: boolean;
  // date of the last recount
  counted: string | null;
  // what one unit cost last time, and the time before
  price: number | null;
  before: number | null;
};

export function stock(d: DB): StockItem[] {
  const buys = d.prepare("select cost * 1.0 / qty each from stock_moves where item_id = ? and kind = 'buy' and removed_at is null order by day desc, id desc limit 2");
  const rows = d.prepare(`select i.id, i.name, i.unit, i.low, ${LEFT} n, f.day counted from stock_items i ${COUNTED} where i.active = 1 order by i.name`).all() as Row[];
  return rows.map((r) => {
    const left = tidy(r.n as number);
    const low = r.low as number;
    const [last, prev] = buys.all(r.id as number) as { each: number }[];
    return {
      id: r.id as number,
      name: r.name as string,
      unit: r.unit as string,
      low,
      left,
      short: left <= low,
      counted: r.counted ? ymd(r.counted as number) : null,
      price: last ? Math.round(last.each) : null,
      before: prev ? Math.round(prev.each) : null,
    };
  });
}

function nameTaken(d: DB, name: string, not = 0) {
  if (d.prepare("select 1 from stock_items where name = ? and active = 1 and id != ?").get(name, not)) throw new ShopError("same_name", "already there");
}

export function addItem(d: DB, a: { name: unknown; unit: unknown; low?: unknown; left?: unknown }, by: number, now = Date.now()) {
  const name = text(a.name, 60, "bad_name");
  const unit = text(a.unit, 20, "bad_unit");
  const low = amount(a.low ?? 0, true);
  const left = amount(a.left ?? 0, true);
  return tx(d, () => {
    nameTaken(d, name);
    const id = Number(d.prepare("insert into stock_items (name, unit, low) values (?, ?, ?)").run(name, unit, low).lastInsertRowid);
    if (left) insert(d, id, "fix", left, 0, dayStart(now), by, now);
    return id;
  });
}

export function editItem(d: DB, a: { id: unknown; name: unknown; unit: unknown; low?: unknown }) {
  const name = text(a.name, 60, "bad_name");
  const unit = text(a.unit, 20, "bad_unit");
  const low = amount(a.low ?? 0, true);
  tx(d, () => {
    const it = item(d, a.id);
    nameTaken(d, name, it.id as number);
    // 2 viss would turn into 2 ticals
    if (unit !== it.unit && d.prepare("select 1 from stock_moves where item_id = ? and kind != 'fix' and removed_at is null").get(it.id as number)) throw new ShopError("unit_used", "unit already in use");
    d.prepare("update stock_items set name = ?, unit = ?, low = ? where id = ?").run(name, unit, low, it.id as number);
  });
}

// what was bought still counts in the profit, so it only leaves the list
export function hideItem(d: DB, id: unknown) {
  d.prepare("update stock_items set active = 0 where id = ?").run(item(d, id).id as number);
}

function insert(d: DB, id: number, kind: Kind, qty: number, cost: number, day: number, by: number, now: number) {
  d.prepare('insert into stock_moves (item_id, kind, qty, cost, day, at, "by") values (?, ?, ?, ?, ?, ?, ?)').run(id, kind, qty, cost, day, now, by);
}

export function buy(d: DB, a: { id: unknown; qty: unknown; cost: unknown; day?: unknown }, by: number, now = Date.now()) {
  insert(d, item(d, a.id).id as number, "buy", amount(a.qty), money(a.cost), shopDay(a.day, now), by, now);
}

// going below zero is let through: the milk is out of the fridge either way, somebody forgot to write down buying it
export function use(d: DB, a: { id: unknown; qty: unknown; day?: unknown }, by: number, now = Date.now()) {
  insert(d, item(d, a.id).id as number, "use", amount(a.qty), 0, shopDay(a.day, now), by, now);
}

export function count(d: DB, a: { id: unknown; left: unknown }, by: number, now = Date.now()) {
  const real = amount(a.left, true);
  insert(d, item(d, a.id).id as number, "fix", real, 0, dayStart(now), by, now);
}

export function addCost(d: DB, a: { name: unknown; amount: unknown; day?: unknown }, by: number, now = Date.now()) {
  d.prepare('insert into costs (name, amount, day, at, "by") values (?, ?, ?, ?, ?)').run(text(a.name, 60, "bad_name"), money(a.amount), shopDay(a.day, now), now, by);
}

export function remove(d: DB, what: "stock_moves" | "costs", id: unknown, by: number, now = Date.now()) {
  if (typeof id !== "number") throw new ShopError("no_move", "no such row");
  const r = d.prepare(`update ${what} set removed_at = ?, removed_by = ? where id = ? and removed_at is null`).run(now, by, id);
  if (r.changes === 0) throw new ShopError("no_move", "no such row");
}

export type StockMove = { id: number; item: number; name: string; unit: string; kind: Kind; qty: number; cost: number; day: number; by: string | null };
export type Cost = { id: number; name: string; amount: number; day: number; by: string | null };

const MOVES = `select m.id, m.item_id item, i.name, i.unit, m.kind, m.qty, m.cost, m.day, s.name "by"
  from stock_moves m join stock_items i on i.id = m.item_id left join staff s on s.id = m."by" where m.removed_at is null`;

export function itemLog(d: DB, id: number): StockMove[] {
  return d.prepare(`${MOVES} and m.item_id = ? order by m.day desc, m.id desc limit 40`).all(id) as StockMove[];
}

export function costs(d: DB, from: number, to: number): Cost[] {
  return d
    .prepare('select c.id, c.name, c.amount, c.day, s.name "by" from costs c left join staff s on s.id = c."by" where c.removed_at is null and c.day >= ? and c.day < ? order by c.day desc, c.id desc')
    .all(from, to) as Cost[];
}

export function log(d: DB, from: number, to: number) {
  return { moves: d.prepare(`${MOVES} and m.day >= ? and m.day < ? order by m.day desc, m.id desc`).all(from, to) as StockMove[], costs: costs(d, from, to) };
}

export type Unit = "day" | "week" | "month";
export type Period = { from: number; to: number; sold: number; bought: number; other: number; left: number; bills: number };

function sums(d: DB, from: number, to: number): Period {
  const s = d.prepare("select coalesce(sum(total), 0) sold, count(*) n from tabs where status = 'closed' and total > 0 and closed_at >= ? and closed_at < ?").get(from, to) as { sold: number; n: number };
  const b = d.prepare("select coalesce(sum(cost), 0) n from stock_moves where kind = 'buy' and removed_at is null and day >= ? and day < ?").get(from, to) as { n: number };
  const c = d.prepare("select coalesce(sum(amount), 0) n from costs where removed_at is null and day >= ? and day < ?").get(from, to) as { n: number };
  return { from, to, sold: s.sold, bought: b.n, other: c.n, left: s.sold - b.n - c.n, bills: s.n };
}

// the day, week or month a moment falls in
export function periodOf(unit: Unit, at: number) {
  return rangeBounds(unit === "day" ? "today" : unit, at)!;
}

// newest first, going back to the first one with anything in it
export function compare(d: DB, unit: Unit, now = Date.now(), n = unit === "day" ? 31 : unit === "week" ? 16 : 24): Period[] {
  const out: Period[] = [];
  let p = periodOf(unit, now);
  for (let i = 0; i < n; i++) {
    out.push(sums(d, p.from, p.to));
    p = periodOf(unit, p.from - DAY);
  }
  while (out.length > 1 && !out.at(-1)!.bills && !out.at(-1)!.bought && !out.at(-1)!.other) out.pop();
  return out;
}

// one week next to the one before it, dish by dish
export function period(d: DB, unit: Unit, at: number) {
  const p = periodOf(unit, at);
  const prev = periodOf(unit, p.from - DAY);
  const had = new Map(topItems(d, prev.from, prev.to, ITEMS_ALL).map((x) => [x.name, x.qty]));
  const now = topItems(d, p.from, p.to, ITEMS_ALL);
  const names = new Set(now.map((x) => x.name));
  const gone: ItemSum[] = [...had.keys()].filter((name) => !names.has(name)).map((name) => ({ name, qty: 0, money: 0 }));
  const bought = d
    .prepare(
      `select i.id, i.name, i.unit, round(sum(case m.kind when 'buy' then m.qty else 0 end), 2) bought, sum(m.cost) cost,
         round(sum(case m.kind when 'use' then m.qty else 0 end), 2) used
       from stock_moves m join stock_items i on i.id = m.item_id
       where m.removed_at is null and m.kind != 'fix' and m.day >= ? and m.day < ? group by i.id order by cost desc, i.name`,
    )
    .all(p.from, p.to) as { id: number; name: string; unit: string; bought: number; cost: number; used: number }[];
  return {
    now: sums(d, p.from, p.to),
    before: sums(d, prev.from, prev.to),
    dishes: [...now, ...gone].map((x) => ({ ...x, before: had.get(x.name) ?? 0 })),
    stock: bought,
    costs: costs(d, p.from, p.to),
  };
}
