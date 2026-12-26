import { randomBytes } from "node:crypto";
import { tx, type DB } from "./db";
import { dayStart } from "./my";

export { dayStart } from "./my";

export type Station = "food" | "drink";
// self = no counter, the waiter grabs it on the way (samosa, cigarettes)
export type Goes = Station | "self";

// where an item goes, and which counter may say it ran out (self ones have none, so the category's)
export const GOES = "coalesce(i.station, case when c.self = 1 then 'self' else c.station end)";
export const COUNTER = "coalesce(nullif(i.station, 'self'), c.station)";
export type LineStatus = "queued" | "ready" | "served" | "cancelled";
export type PickedOption = { group: string; name: string; price: number; isDefault?: boolean };

export class ShopError extends Error {
  constructor(public code: string, message: string, public extra?: unknown) {
    super(message);
  }
}

type Row = Record<string, unknown>;
const one = (d: DB, sql: string, ...args: (string | number | null)[]) =>
  d.prepare(sql).get(...args) as Row | undefined;
const run = (d: DB, sql: string, ...args: (string | number | null)[]) =>
  d.prepare(sql).run(...args);

export function openTabFor(d: DB, tableId: number): number | null {
  const r = one(d, "select id from tabs where table_id = ? and status = 'open'", tableId);
  if (r) return r.id as number;
  const j = one(d, "select b.id from joined j join tabs b on b.id = j.tab_id where j.table_id = ? and b.status = 'open'", tableId);
  return j ? (j.id as number) : null;
}

const openCount = (d: DB, tableId: number) => one(d, "select count(*) c from tabs where table_id = ? and status = 'open'", tableId)!.c as number;

export function openTable(d: DB, tableId: number, waiterId: number, now = Date.now()) {
  return tx(d, () => {
    const t = one(d, "select id from tables where id = ? and active = 1", tableId);
    if (!t) throw new ShopError("no_table", "table not found");
    const existing = openTabFor(d, tableId);
    if (existing) return existing;
    // left from a bill that's been paid. kept until now so reopening that one brings its tables back
    run(d, "delete from joined where table_id = ?", tableId);
    const r = run(d, "insert into tabs (table_id, waiter_id, opened_at) values (?, ?, ?)", tableId, waiterId, now);
    return Number(r.lastInsertRowid);
  });
}

export function newTakeaway(d: DB, waiterId: number, now = Date.now()) {
  return tx(d, () => {
    const since = dayStart(now);
    // highest number handed out today, not a count: one that moved to a table still used its number.
    // one still waiting from yesterday keeps its number too, two bags called 1 is how they get swapped
    const n = one(
      d,
      `select coalesce(max(cast(t.label as integer)), 0) n from tables t where t.kind = 'takeaway'
       and (t.created_at >= ? or exists (select 1 from tabs where table_id = t.id and (opened_at >= ? or status = 'open')))`,
      since,
      since,
    )!.n as number;
    const label = String(n + 1);
    const tr = run(d, "insert into tables (label, kind, sort, created_at) values (?, 'takeaway', 1000, ?)", label, now);
    const tableId = Number(tr.lastInsertRowid);
    const r = run(d, "insert into tabs (table_id, waiter_id, opened_at) values (?, ?, ?)", tableId, waiterId, now);
    return { tableId, tabId: Number(r.lastInsertRowid), label };
  });
}

export type NewLine = { id: string; itemId: number; qty: number; optionIds: number[]; note?: string | null; parcel?: boolean };

// lines carry ids made on the tablet, so sending the same round twice
// (bad wifi, double tap) only stores it once
export function sendRound(d: DB, tabId: number, waiterId: number, lines: NewLine[], now = Date.now()) {
  return tx(d, () => {
    // a retry of a round that already went in is fine even if the table closed since,
    // the waiter should hear "sent", not "not sent"
    const fresh = lines.filter((l) => !one(d, "select 1 from lines where id = ?", l.id));
    if (fresh.length === 0) return { round: null, added: 0 };
    const tab = one(d, "select status from tabs where id = ?", tabId);
    if (!tab || tab.status !== "open") throw new ShopError("tab_closed", "table is not open");

    const prepared = prepare(d, fresh, now);

    const round = ((one(d, "select max(round) r from lines where tab_id = ?", tabId)!.r as number | null) ?? 0) + 1;
    for (const p of prepared) insertLine(d, tabId, round, p, waiterId, now, now);
    return { round, added: prepared.length };
  });
}

type Prepared = {
  id: string;
  itemId: number;
  name: string;
  station: Goes;
  qty: number;
  unit: number;
  options: PickedOption[];
  note: string | null;
  parcel: boolean;
  pieces: number;
};

// checks what the tablet picked against the menu as it is now, and prices it
function prepare(d: DB, lines: NewLine[], now: number): Prepared[] {
  const soldOut: string[] = [];
  const prepared = lines.map((l) => {
    if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > 99) throw new ShopError("bad_qty", "bad quantity");
    if (new Set(l.optionIds).size !== l.optionIds.length) throw new ShopError("dup_option", "same choice twice");
    const item = one(
      d,
      `select i.id, i.name, i.price, i.parcel_extra, i.sold_out, i.pieces, ${GOES} station from items i
       join categories c on c.id = i.category_id where i.id = ? and i.active = 1`,
      l.itemId,
    );
    if (!item) throw new ShopError("no_item", "item not found");
    if (isOut(item.sold_out, now)) soldOut.push(item.name as string);

    const groups: { id: number; multi: boolean; name: string }[] = [];
    const picked: PickedOption[] = l.optionIds.map((oid) => {
      const o = one(
        d,
        `select o.name, o.price, o.is_default, o.sold_out, g.id gid, g.multi, g.name gname from options o
         join option_groups g on g.id = o.group_id where o.id = ? and g.item_id = ?`,
        oid,
        l.itemId,
      );
      if (!o) throw new ShopError("bad_option", "option does not belong to item");
      if (isOut(o.sold_out, now)) soldOut.push(`${item.name} (${o.name})`);
      const g = { id: o.gid as number, multi: !!o.multi, name: o.gname as string };
      groups.push(g);
      return { group: g.name, name: o.name as string, price: o.price as number, isDefault: !!o.is_default };
    });
    for (const g of groups) {
      if (!g.multi && groups.filter((x) => x.id === g.id).length > 1) throw new ShopError("too_many_options", "one choice only", g.name);
    }
    // a pick-one group always needs an answer. groups with nothing in them can't be answered, skip those
    const unanswered = one(
      d,
      `select g.name from option_groups g where g.item_id = ? and g.multi = 0
       and exists (select 1 from options where group_id = g.id)
       and g.id not in (${groups.map((g) => g.id).join(",") || "0"}) order by g.sort, g.id`,
      l.itemId,
    );
    if (unanswered) throw new ShopError("option_missing", "pick one", unanswered.name as string);
    // parcel can cost more (cup, bag), so the extra is part of the line's price
    const unit = Math.max(0, (item.price as number) + picked.reduce((s, o) => s + o.price, 0) + (l.parcel ? (item.parcel_extra as number) : 0));
    // 1 serving of 4 goes on the bill as 4 at a quarter of the price, so what comes back can just come off
    const pieces = item.pieces as number;
    return {
      id: l.id,
      itemId: item.id as number,
      name: item.name as string,
      station: item.station as Goes,
      qty: pieces ? l.qty * pieces : l.qty,
      unit: pieces ? Math.round(unit / pieces) : unit,
      options: picked,
      note: l.note?.trim() || null,
      parcel: !!l.parcel,
      pieces,
    };
  });
  if (soldOut.length) throw new ShopError("sold_out", "sold out", soldOut);

  return prepared;
}

function insertLine(d: DB, tabId: number, round: number, p: Prepared, waiterId: number, createdAt: number, now: number, from: string | null = null) {
  // nobody has to make these, so they're ready to take the moment they're sent
  const self = p.station === "self";
  run(
    d,
    `insert into lines (id, tab_id, round, item_id, name, station, qty, unit_price, options, note, parcel, waiter_id, created_at, pieces, status, ready_at, changed_from)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    p.id,
    tabId,
    round,
    p.itemId,
    p.name,
    p.station,
    p.qty,
    p.unit,
    JSON.stringify(p.options),
    p.note,
    p.parcel ? 1 : 0,
    waiterId,
    createdAt,
    p.pieces,
    self ? "ready" : "queued",
    self ? now : null,
    from,
  );
}

function line(d: DB, id: string) {
  const l = one(d, "select * from lines where id = ?", id);
  if (!l) throw new ShopError("no_line", "line not found");
  return l;
}

export function liveQty(d: DB, lineId: string) {
  const l = line(d, lineId);
  const gone = one(d, "select coalesce(sum(qty), 0) q from cancels where line_id = ? and status = 'accepted'", lineId)!.q as number;
  return (l.qty as number) - gone;
}

export function markReady(d: DB, lineId: string, by: number | null = null, now = Date.now()) {
  return tx(d, () => {
    const l = line(d, lineId);
    if (l.status !== "queued") throw new ShopError("bad_state", "not waiting");
    run(d, "update lines set status = 'ready', ready_at = ?, ready_by = ? where id = ?", now, by, lineId);
  });
}

// three teas for a table rarely come out at once. one tap is one cup: it goes on as a line of its own
// and the rest stay on the counter under the same id. the last one just marks the line
export function markReadyOne(d: DB, lineId: string, by: number | null = null, now = Date.now()) {
  return tx(d, () => {
    const l = line(d, lineId);
    if (l.status !== "queued") throw new ShopError("bad_state", "not waiting");
    // one left, or one plus a cup they may not want: the whole line goes, the cancel still waits on it
    // and nobody hands out a plate of samosas one at a time
    if (l.pieces || liveQty(d, lineId) - pendingQty(d, lineId) < 2) {
      run(d, "update lines set status = 'ready', ready_at = ?, ready_by = ? where id = ?", now, by, lineId);
      return lineId;
    }
    // not a count: an undone one is deleted, and a reused id would look old to the tablets that saw it
    const id = `${lineId}_${Math.random().toString(36).slice(2, 6)}`;
    run(d, "update lines set qty = qty - 1 where id = ?", lineId);
    run(
      d,
      `insert into lines (id, tab_id, round, item_id, name, station, qty, unit_price, options, note, parcel, waiter_id, created_at,
         status, ready_at, ready_by, split_from)
       select ?, tab_id, round, item_id, name, station, 1, unit_price, options, note, parcel, waiter_id, created_at,
         'ready', ?, ?, id from lines where id = ?`,
      id,
      now,
      by,
      lineId,
    );
    return id;
  });
}

// a whole pile or ticket at once. anything already done or cancelled in the meantime
// is skipped rather than failing the lot
export function markReadyMany(d: DB, lineIds: string[], by: number | null = null, now = Date.now()) {
  return tx(d, () => {
    const done: string[] = [];
    for (const id of new Set(lineIds)) {
      const r = run(d, "update lines set status = 'ready', ready_at = ?, ready_by = ? where id = ? and status = 'queued'", now, by, id);
      if (Number(r.changes) > 0) done.push(id);
    }
    return done;
  });
}

export function undoReady(d: DB, lineId: string) {
  return tx(d, () => {
    const l = line(d, lineId);
    if (l.status !== "ready") throw new ShopError("bad_state", "not ready");
    // a cup that went ready on its own goes back onto the line it came from, so the counter sees ×3 again
    const from = l.split_from ? one(d, "select id, status from lines where id = ?", l.split_from as string) : undefined;
    const touched = one(d, "select 1 from cancels where line_id = ?", lineId);
    if (from?.status === "queued" && !touched) {
      run(d, "update lines set qty = qty + ? where id = ?", l.qty as number, from.id as string);
      run(d, "delete from lines where id = ?", lineId);
      return from.id as string;
    }
    run(d, "update lines set status = 'queued', ready_at = null, ready_by = null where id = ?", lineId);
    return lineId;
  });
}

function pendingQty(d: DB, lineId: string) {
  return one(d, "select coalesce(sum(qty), 0) q from cancels where line_id = ? and status = 'pending'", lineId)!.q as number;
}

export function markServed(d: DB, lineId: string, by: number, now = Date.now()) {
  return tx(d, () => {
    const l = line(d, lineId);
    // two waiters tapped the same one, it's on the table either way
    if (l.status === "served") return;
    if (l.status !== "ready") throw new ShopError("bad_state", "not ready");
    // the kitchen still has to answer a cancel on this one, don't let it walk out
    if (pendingQty(d, lineId) > 0) throw new ShopError("cancel_pending", "cancel waiting for kitchen");
    run(d, "update lines set status = 'served', served_at = ?, served_by = ? where id = ?", now, by, lineId);
  });
}

// served by mistake. only while the table is still open and nobody has forgotten about it
export function unserve(d: DB, lineId: string, now = Date.now()) {
  return tx(d, () => {
    const l = line(d, lineId);
    if (l.status !== "served") throw new ShopError("bad_state", "not served");
    if (!isOpenTab(d, l.tab_id as number)) throw new ShopError("tab_closed", "table is not open");
    if (now - (l.served_at as number) > 10 * 60_000) throw new ShopError("too_old", "served a while ago");
    run(d, "update lines set status = 'ready', served_at = null, served_by = null where id = ?", lineId);
  });
}

// the whole ready pile for a table at once. same as markServed but skips what can't go instead of failing the lot
export function markServedMany(d: DB, lineIds: string[], by: number, now = Date.now()) {
  return tx(d, () => {
    const done: string[] = [];
    for (const id of new Set(lineIds)) {
      const r = run(
        d,
        `update lines set status = 'served', served_at = ?, served_by = ? where id = ? and status = 'ready'
         and not exists (select 1 from cancels where line_id = lines.id and status = 'pending')`,
        now,
        by,
        id,
      );
      if (Number(r.changes) > 0) done.push(id);
    }
    return done;
  });
}

// the customer already got it but shouldn't pay (wrong dish, spilled). goes in as an accepted cancel so
// the bill drops and the line stays on the tab with who and why
export function takeOff(d: DB, lineId: string, qty: number, why: string | null, by: number, now = Date.now()) {
  return tx(d, () => {
    const l = line(d, lineId);
    if (l.status !== "served") throw new ShopError("bad_state", "not served");
    if (!isOpenTab(d, l.tab_id as number)) throw new ShopError("tab_closed", "table is not open");
    if (!Number.isInteger(qty) || qty < 1 || qty > liveQty(d, lineId)) throw new ShopError("bad_qty", "bad quantity");
    const reason = why?.trim().slice(0, 120);
    if (!reason) throw new ShopError("no_reason", "needs a reason");
    logBill(d, "off", l.tab_id as number, by, (l.unit_price as number) * qty, `${l.name} ×${qty} · ${reason}`, now);
    const r = run(
      d,
      "insert into cancels (line_id, qty, status, asked_by, asked_at, decided_by, decided_at, why) values (?, ?, 'accepted', ?, ?, ?, ?, ?)",
      lineId,
      qty,
      by,
      now,
      by,
      now,
      reason,
    );
    return Number(r.lastInsertRowid);
  });
}

// tapped the wrong thing. the cancel row stays, marked refused, so nothing disappears from the record
export function undoTakeOff(d: DB, cancelId: number, by: number, now = Date.now()) {
  return tx(d, () => {
    const c = one(d, "select * from cancels where id = ? and status = 'accepted' and why is not null", cancelId);
    if (!c) throw new ShopError("no_cancel", "not found");
    const l = line(d, c.line_id as string);
    if (!isOpenTab(d, l.tab_id as number)) throw new ShopError("tab_closed", "table is not open");
    run(d, "update cancels set status = 'refused' where id = ?", cancelId);
    logBill(d, "off_undone", l.tab_id as number, by, (l.unit_price as number) * (c.qty as number), `${l.name} ×${c.qty}`, now);
  });
}

// what the waiter sees on the bill for pieces that went back
export const UNUSED = "မသုံးလို့ ပြန်ယူတယ်";

// how many of the cigarettes or samosas they really had. can be counted again until the bill is paid,
// each count replaces the one before
export function countUsed(d: DB, lineId: string, used: number, by: number, now = Date.now()) {
  return tx(d, () => {
    const l = line(d, lineId);
    if (!l.pieces) throw new ShopError("bad_state", "not counted by the piece");
    if (l.status !== "served") throw new ShopError("bad_state", "not served");
    if (!isOpenTab(d, l.tab_id as number)) throw new ShopError("tab_closed", "table is not open");
    const before = liveQty(d, lineId);
    const back = one(d, "select coalesce(sum(qty), 0) q from cancels where line_id = ? and status = 'accepted' and why = ?", lineId, UNUSED)!.q as number;
    const out = before + back;
    if (!Number.isInteger(used) || used < 0 || used > out) throw new ShopError("bad_qty", "more than went out", out);
    if (used === before) return;
    run(d, "update cancels set status = 'refused' where line_id = ? and status = 'accepted' and why = ?", lineId, UNUSED);
    if (used < out)
      run(
        d,
        "insert into cancels (line_id, qty, status, asked_by, asked_at, decided_by, decided_at, why) values (?, ?, 'accepted', ?, ?, ?, ?, ?)",
        lineId,
        out - used,
        by,
        now,
        by,
        now,
        UNUSED,
      );
    // tapping minus three times is one count, only the last one is worth keeping
    run(d, "delete from bill_log where what = 'counted' and line_id = ? and by = ? and at > ?", lineId, by, now - 60_000);
    logBill(d, "counted", l.tab_id as number, by, (l.unit_price as number) * (out - used), `${l.name} ${out} → ${used}`, now, lineId);
  });
}

export type BillEvent = "counted" | "off" | "off_undone" | "reopen" | "method" | "cancelled" | "changed" | "empty" | "float";

// anything that changes money after the fact lands here, the owner reads it in the day view
export function logBill(d: DB, what: BillEvent, tabId: number | null, by: number, amount: number, detail: string | null, now: number, lineId: string | null = null) {
  run(d, "insert into bill_log (at, by, what, tab_id, amount, detail, line_id) values (?, ?, ?, ?, ?, ?, ?)", now, by, what, tabId, amount, detail, lineId);
}

function isOpenTab(d: DB, tabId: number) {
  return one(d, "select status from tabs where id = ?", tabId)?.status === "open";
}

// still on a counter (or waiting to be carried) at an open table, with this many nobody asked about yet
function changeable(d: DB, lineId: string) {
  const l = line(d, lineId);
  if (!isOpenTab(d, l.tab_id as number)) throw new ShopError("tab_closed", "table is not open");
  if (l.status !== "queued" && l.status !== "ready") throw new ShopError("bad_state", "can't cancel this one here");
  return { l, left: liveQty(d, lineId) - pendingQty(d, lineId) };
}

export function askCancel(d: DB, lineId: string, qty: number, by: number, now = Date.now()) {
  return tx(d, () => {
    const { l, left } = changeable(d, lineId);
    if (!Number.isInteger(qty) || qty < 1 || qty > left) throw new ShopError("bad_qty", "bad quantity");
    const r = run(d, "insert into cancels (line_id, qty, asked_by, asked_at) values (?, ?, ?, ?)", lineId, qty, by, now);
    const id = Number(r.lastInsertRowid);
    // no counter to ask
    if (l.station === "self") acceptCancel(d, id, lineId, by, now);
    return id;
  });
}

// same dish, different choices. it's one question for the counter: yes swaps the line, no leaves it as it was
// was = how many the waiter was looking at. a cup that went ready since would come back as an extra one
export function askChange(d: DB, lineId: string, was: number, to: NewLine, by: number, now = Date.now()) {
  return tx(d, () => {
    const { l, left } = changeable(d, lineId);
    if (pendingQty(d, lineId) > 0) throw new ShopError("cancel_pending", "one question at a time");
    if (left < 1 || left !== was) throw new ShopError("stale", "the line is different now");
    if (to.itemId !== l.item_id) throw new ShopError("bad_input", "a change stays the same item");
    const [p] = prepare(d, [to], now);
    const r = run(d, "insert into cancels (line_id, qty, asked_by, asked_at, new_line) values (?, ?, ?, ?, ?)", lineId, left, by, now, JSON.stringify(p));
    const id = Number(r.lastInsertRowid);
    if (l.station === "self") acceptCancel(d, id, lineId, by, now);
    return id;
  });
}

function acceptCancel(d: DB, cancelId: number, lineId: string, by: number, now: number) {
  const c = one(d, "select new_line, asked_by from cancels where id = ?", cancelId)!;
  if (c.new_line) {
    const l = line(d, lineId);
    // not started yet means the customer has been waiting since the first order, so it keeps its place in the queue
    const since = l.status === "queued" ? (l.created_at as number) : now;
    const to = { ...(JSON.parse(c.new_line as string) as Prepared), id: randomBytes(12).toString("hex") };
    insertLine(d, l.tab_id as number, l.round as number, to, c.asked_by as number, since, now, lineId);
  }
  run(d, "update cancels set status = 'accepted', decided_by = ?, decided_at = ? where id = ?", by, now, cancelId);
  if (liveQty(d, lineId) <= 0) run(d, "update lines set status = 'cancelled' where id = ?", lineId);
}

export function decideCancel(d: DB, cancelId: number, accept: boolean, by: number, now = Date.now()) {
  return tx(d, () => {
    const c = one(d, "select * from cancels where id = ?", cancelId);
    if (!c) throw new ShopError("no_cancel", "not found");
    if (c.status !== "pending") return;
    // once it has gone out to the table it can't come off here, that's the cashier's call
    const l = line(d, c.line_id as string);
    if (l.status !== "queued" && l.status !== "ready") accept = false;
    if (accept) acceptCancel(d, cancelId, c.line_id as string, by, now);
    else run(d, "update cancels set status = 'refused', decided_by = ?, decided_at = ? where id = ?", by, now, cancelId);
    // the kitchen answers these. when the till does it instead the owner should see it, food that
    // was made and paid for could disappear this way
    const role = one(d, "select role from staff where id = ?", by)?.role;
    if (accept && c.new_line && (role === "cashier" || role === "owner")) {
      const p = JSON.parse(c.new_line as string) as Prepared;
      logBill(d, "changed", l.tab_id as number, by, p.unit * p.qty - (l.unit_price as number) * (c.qty as number), `${l.name} ×${c.qty}`, now);
    } else if (accept && (role === "cashier" || role === "owner"))
      logBill(d, "cancelled", l.tab_id as number, by, (l.unit_price as number) * (c.qty as number), `${l.name} ×${c.qty}`, now);
  });
}

// sold_out holds when it ran out. it only counts for that shop day, so nobody has to
// remember to put things back on in the morning
export function isOut(soldOut: unknown, now = Date.now()) {
  return (soldOut as number) > 0 && (soldOut as number) >= dayStart(now);
}

export function setSoldOut(d: DB, itemId: number, soldOut: boolean, now = Date.now()) {
  run(d, "update items set sold_out = ? where id = ?", soldOut ? now : 0, itemId);
}

// two groups at one table get their own orders: 1A and 1B. never more than two
const parts = ["A", "B"];

export function splitTab(d: DB, tabId: number, waiterId: number, now = Date.now()) {
  return tx(d, () => {
    const tab = one(d, "select b.table_id, b.status, b.part, t.kind from tabs b join tables t on t.id = b.table_id where b.id = ?", tabId);
    if (!tab || tab.status !== "open") throw new ShopError("tab_closed", "table is not open");
    if (tab.kind !== "table") throw new ShopError("no_split", "takeaway can't be split");
    const tableId = tab.table_id as number;
    if (openCount(d, tableId) >= parts.length) throw new ShopError("too_many", "already split");
    if (!tab.part) run(d, "update tabs set part = ? where id = ?", freePart(d, tableId), tabId);
    const next = freePart(d, tableId);
    return Number(run(d, "insert into tabs (table_id, waiter_id, opened_at, part) values (?, ?, ?, ?)", tableId, waiterId, now, next).lastInsertRowid);
  });
}

// a letter stays with its group until they leave, even if the other group goes first,
// so tickets already on the counter don't change name
function freePart(d: DB, tableId: number) {
  const open = new Set((d.prepare("select part from tabs where table_id = ? and status = 'open'").all(tableId) as { part: string | null }[]).map((r) => r.part));
  const next = parts.find((p) => !open.has(p));
  if (!next) throw new ShopError("too_many", "too many parts");
  return next;
}

export type Mark = "ok" | "out" | { slow: number };

// slow is for whole dishes, a single choice is either there or it isn't
export function markItems(d: DB, itemIds: number[], optionIds: number[], as: Mark, now = Date.now()) {
  const out = as === "out" ? now : 0;
  const slow = typeof as === "object" ? as.slow : 0;
  if (slow && optionIds.length) throw new ShopError("bad_input", "a choice can't be slow");
  return tx(d, () => {
    let skipped = 0;
    for (const id of itemIds) {
      // ticking everything as slow mustn't bring back what already ran out
      if (slow && isOut(d.prepare("select sold_out s from items where id = ?").get(id)?.s, now)) skipped++;
      else run(d, "update items set sold_out = ?, slow_min = ?, slow_at = ? where id = ?", out, slow, slow ? now : 0, id);
    }
    for (const id of optionIds) setOptionSoldOut(d, id, as === "out", now);
    return { skipped };
  });
}

// wears off at 5am like sold out does
export const slowNow = (min: unknown, at: unknown, now = Date.now()) => (isOut(at, now) ? (min as number) : 0);

export function setOptionSoldOut(d: DB, optionId: number, soldOut: boolean, now = Date.now()) {
  run(d, "update options set sold_out = ? where id = ?", soldOut ? now : 0, optionId);
}

export function setTabNote(d: DB, tabId: number, note: string | null) {
  const r = run(d, "update tabs set note = ? where id = ? and status = 'open'", note?.trim().slice(0, 200) || null, tabId);
  if (!r.changes) throw new ShopError("tab_closed", "table is not open");
}

function retireTakeaway(d: DB, tableId: number) {
  run(d, "update tables set active = 0 where id = ? and kind = 'takeaway'", tableId);
}

export function moveTab(d: DB, tabId: number, toTableId: number) {
  return tx(d, () => {
    const tab = one(d, "select table_id, status from tabs where id = ?", tabId);
    if (!tab || tab.status !== "open") throw new ShopError("tab_closed", "table is not open");
    if (!one(d, "select 1 from tables where id = ? and active = 1 and kind = 'table'", toTableId)) throw new ShopError("no_table", "table not found");
    if (openTabFor(d, toTableId)) throw new ShopError("table_busy", "that table is taken");
    // the whole party gets up, so the table next to it is free too
    run(d, "delete from joined where tab_id = ? or table_id = ?", tabId, toTableId);
    // a split part moving to its own table is just that table now
    run(d, "update tabs set table_id = ?, part = null where id = ?", toTableId, tabId);
    retireTakeaway(d, tab.table_id as number);
  });
}

export function mergeTab(d: DB, fromTabId: number, intoTabId: number, now = Date.now()) {
  return tx(d, () => {
    if (fromTabId === intoTabId) throw new ShopError("same_tab", "same table");
    const from = one(d, "select table_id, status, note from tabs where id = ?", fromTabId);
    const into = one(d, "select status, note from tabs where id = ?", intoTabId);
    if (!from || from.status !== "open" || !into || into.status !== "open") throw new ShopError("tab_closed", "table is not open");
    // keep rounds in order after the ones already on the target table
    const base = (one(d, "select max(round) r from lines where tab_id = ?", intoTabId)!.r as number | null) ?? 0;
    run(d, "update lines set tab_id = ?, round = round + ? where tab_id = ?", intoTabId, base, fromTabId);
    const note = [into.note, from.note].filter(Boolean).join("၊ ") || null;
    run(d, "update tabs set note = ? where id = ?", note, intoTabId);
    run(d, "update tabs set status = 'closed', closed_at = ? where id = ?", now, fromTabId);
    retireTakeaway(d, from.table_id as number);
    // they're still sitting at it, so it stays taken. a half that joins the other half leaves nothing over
    const at = from.table_id as number;
    const kindOf = (tab: number) => one(d, "select t.kind from tabs b join tables t on t.id = b.table_id where b.id = ?", tab)!.kind;
    // gone into a parcel, nobody's sitting any more
    if (kindOf(intoTabId) === "takeaway") run(d, "delete from joined where tab_id = ?", fromTabId);
    else {
      run(d, "update joined set tab_id = ? where tab_id = ?", intoTabId, fromTabId);
      if (kindOf(fromTabId) === "table" && !openTabFor(d, at)) join(d, at, intoTabId);
    }
  });
}

const join = (d: DB, tableId: number, tabId: number) => run(d, "insert or replace into joined (table_id, tab_id) values (?, ?)", tableId, tabId);

// more chairs, same order: nobody has opened the other table yet
export function joinTable(d: DB, tabId: number, tableId: number) {
  tx(d, () => {
    const tab = one(d, "select b.status, t.kind from tabs b join tables t on t.id = b.table_id where b.id = ?", tabId);
    if (!tab || tab.status !== "open") throw new ShopError("tab_closed", "table is not open");
    if (tab.kind !== "table" || !one(d, "select 1 from tables where id = ? and active = 1 and kind = 'table'", tableId)) throw new ShopError("no_table", "table not found");
    const there = openTabFor(d, tableId);
    if (there === tabId) return;
    if (there) throw new ShopError("table_busy", "that table is taken");
    join(d, tableId, tabId);
  });
}

export function unjoinTable(d: DB, tabId: number, tableId: number) {
  if (!isOpenTab(d, tabId)) throw new ShopError("tab_closed", "table is not open");
  run(d, "delete from joined where table_id = ? and tab_id = ?", tableId, tabId);
}

export function billTotal(d: DB, tabId: number) {
  return one(
    d,
    `select coalesce(sum(l.unit_price * (l.qty - coalesce((select sum(qty) from cancels where line_id = l.id and status = 'accepted'), 0))), 0) t
     from lines l where l.tab_id = ? and l.status != 'cancelled'`,
    tabId,
  )!.t as number;
}

function payMethod(d: DB, id: number) {
  const m = one(d, "select id, name from pay_methods where id = ? and active = 1", id);
  if (!m) throw new ShopError("bad_method", "no such way to pay");
  return m;
}

// expect is the total the cashier was looking at. if a cancel or a new round landed
// since, stop them so they don't take the wrong amount
export function closeTab(d: DB, tabId: number, pay: { methodId: number | null; expect: number }, by: number, now = Date.now()) {
  return tx(d, () => {
    const tab = one(d, "select status, table_id from tabs where id = ?", tabId);
    if (!tab || tab.status !== "open") throw new ShopError("tab_closed", "table is not open");
    const waiting = one(d, "select count(*) c from lines where tab_id = ? and status in ('queued','ready')", tabId)!.c as number;
    if (waiting > 0) throw new ShopError("not_done", "food still coming", waiting);
    const total = billTotal(d, tabId);
    if (total !== pay.expect) throw new ShopError("bill_changed", "bill changed", total);
    // nothing to pay (opened by mistake, all cancelled) closes without a method
    const m = total === 0 && pay.methodId === null ? { id: null, name: null } : payMethod(d, pay.methodId ?? 0);
    run(
      d,
      "update tabs set status = 'closed', closed_at = ?, total = ?, pay_method = ?, pay_method_id = ?, closed_by = ? where id = ?",
      now,
      total,
      m.name as string | null,
      m.id as number | null,
      by,
      tabId,
    );
    if (total === 0) {
      // a changed dish is in here twice, only what it became counts
      const was = one(d, "select coalesce(sum(unit_price * qty), 0) t from lines l where tab_id = ? and not exists (select 1 from lines n where n.changed_from = l.id)", tabId)!
        .t as number;
      if (was > 0) logBill(d, "empty", tabId, by, was, null, now);
    }
    retireTakeaway(d, tab.table_id as number);
  });
}

// for "closed the wrong table". only today's, and not if someone has sat down there since
export function reopenTab(d: DB, tabId: number, by: number, now = Date.now()) {
  return tx(d, () => {
    const tab = one(d, "select status, table_id, part, closed_at, total, pay_method from tabs where id = ?", tabId);
    // no total means it was merged into another table, not paid. nothing to bring back
    if (!tab || tab.status !== "closed" || tab.total === null) throw new ShopError("not_closed", "not closed");
    if ((tab.closed_at as number) < dayStart(now)) throw new ShopError("too_old", "closed before today");
    const taken = one(
      d,
      "select 1 from tabs where table_id = ? and status = 'open' and coalesce(part, '') = coalesce(?, '')",
      tab.table_id as number,
      (tab.part as string) ?? null,
    );
    const tableId = tab.table_id as number;
    const shared = !openCount(d, tableId) && openTabFor(d, tableId);
    if (taken || shared || openCount(d, tableId) >= parts.length) throw new ShopError("table_taken", "table is in use again");
    const t = one(d, "select kind, active from tables where id = ?", tab.table_id as number)!;
    if (t.kind === "table" && !t.active) throw new ShopError("table_taken", "table was removed");
    run(
      d,
      "update tabs set status = 'open', closed_at = null, total = null, pay_method = null, pay_method_id = null, closed_by = null where id = ?",
      tabId,
    );
    run(d, "update tables set active = 1 where id = ? and kind = 'takeaway'", tab.table_id as number);
    if (tab.total) logBill(d, "reopen", tabId, by, tab.total as number, tab.pay_method as string | null, now);
  });
}

export function changePayMethod(d: DB, tabId: number, methodId: number, by: number, now = Date.now()) {
  return tx(d, () => {
    const tab = one(d, "select status, closed_at, total, pay_method, pay_method_id from tabs where id = ?", tabId);
    if (!tab || tab.status !== "closed") throw new ShopError("not_closed", "not closed");
    // older days are counted and done
    if ((tab.closed_at as number) < dayStart(now)) throw new ShopError("too_old", "closed before today");
    const m = payMethod(d, methodId);
    if (m.id === tab.pay_method_id) return;
    logBill(d, "method", tabId, by, (tab.total as number) ?? 0, `${tab.pay_method ?? "?"} → ${m.name}`, now);
    run(d, "update tabs set pay_method = ?, pay_method_id = ? where id = ?", m.name as string, m.id as number, tabId);
  });
}

export function stationOfLine(d: DB, lineId: string) {
  return line(d, lineId).station as Goes;
}

export function stationOfCancel(d: DB, cancelId: number) {
  const r = one(d, "select l.station from cancels c join lines l on l.id = c.line_id where c.id = ?", cancelId);
  if (!r) throw new ShopError("no_cancel", "not found");
  return r.station as Goes;
}

export function stationOfItem(d: DB, itemId: number) {
  const r = one(d, `select ${COUNTER} station from items i join categories c on c.id = i.category_id where i.id = ?`, itemId);
  if (!r) throw new ShopError("no_item", "item not found");
  return r.station as Station;
}

export function stationOfOption(d: DB, optionId: number) {
  const r = one(d, `select ${COUNTER} station from options o join option_groups g on g.id = o.group_id join items i on i.id = g.item_id join categories c on c.id = i.category_id where o.id = ?`, optionId);
  if (!r) throw new ShopError("no_option", "option not found");
  return r.station as Station;
}
