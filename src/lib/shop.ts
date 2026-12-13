import { tx, type DB } from "./db";

export type Station = "food" | "drink";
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

// shop day starts 5am Yangon time (UTC+6:30, no daylight saving)
const YANGON = 6.5 * 3600_000;
export function dayStart(now = Date.now()) {
  const local = now + YANGON - 5 * 3600_000;
  return local - (local % 86400_000) - YANGON + 5 * 3600_000;
}

export function openTabFor(d: DB, tableId: number): number | null {
  const r = one(d, "select id from tabs where table_id = ? and status = 'open'", tableId);
  return r ? (r.id as number) : null;
}

export function openTable(d: DB, tableId: number, waiterId: number, now = Date.now()) {
  return tx(d, () => {
    const t = one(d, "select id from tables where id = ? and active = 1", tableId);
    if (!t) throw new ShopError("no_table", "table not found");
    const existing = openTabFor(d, tableId);
    if (existing) return existing;
    const r = run(d, "insert into tabs (table_id, waiter_id, opened_at) values (?, ?, ?)", tableId, waiterId, now);
    return Number(r.lastInsertRowid);
  });
}

export function newTakeaway(d: DB, waiterId: number, now = Date.now()) {
  return tx(d, () => {
    const since = dayStart(now);
    const n = one(
      d,
      `select count(*) c from tables t where t.kind = 'takeaway'
       and exists (select 1 from tabs where table_id = t.id and opened_at >= ?)`,
      since,
    )!.c as number;
    const label = String(n + 1);
    const tr = run(d, "insert into tables (label, kind, sort) values (?, 'takeaway', 1000)", label);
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
    const tab = one(d, "select status from tabs where id = ?", tabId);
    if (!tab || tab.status !== "open") throw new ShopError("tab_closed", "table is not open");

    const fresh = lines.filter((l) => !one(d, "select 1 from lines where id = ?", l.id));
    if (fresh.length === 0) return { round: null, added: 0 };

    const soldOut: string[] = [];
    const prepared = fresh.map((l) => {
      if (!Number.isInteger(l.qty) || l.qty < 1) throw new ShopError("bad_qty", "bad quantity");
      const item = one(
        d,
        `select i.id, i.name, i.price, i.parcel_extra, i.sold_out, c.station from items i
         join categories c on c.id = i.category_id where i.id = ? and i.active = 1`,
        l.itemId,
      );
      if (!item) throw new ShopError("no_item", "item not found");
      if (item.sold_out) soldOut.push(item.name as string);

      const picked: PickedOption[] = l.optionIds.map((oid) => {
        const o = one(
          d,
          `select o.name, o.price, o.is_default, o.sold_out, g.name gname from options o
           join option_groups g on g.id = o.group_id where o.id = ? and g.item_id = ?`,
          oid,
          l.itemId,
        );
        if (!o) throw new ShopError("bad_option", "option does not belong to item");
        if (o.sold_out) soldOut.push(`${item.name} (${o.name})`);
        return { group: o.gname as string, name: o.name as string, price: o.price as number, isDefault: !!o.is_default };
      });
      // parcel can cost more (cup, bag), so the extra is part of the line's price
      const unit = (item.price as number) + picked.reduce((s, o) => s + o.price, 0) + (l.parcel ? (item.parcel_extra as number) : 0);
      return { l, item, picked, unit };
    });
    if (soldOut.length) throw new ShopError("sold_out", "sold out", soldOut);

    const round = ((one(d, "select max(round) r from lines where tab_id = ?", tabId)!.r as number | null) ?? 0) + 1;
    for (const p of prepared) {
      run(
        d,
        `insert into lines (id, tab_id, round, item_id, name, station, qty, unit_price, options, note, parcel, waiter_id, created_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        p.l.id,
        tabId,
        round,
        p.item.id as number,
        p.item.name as string,
        p.item.station as string,
        p.l.qty,
        p.unit,
        JSON.stringify(p.picked),
        p.l.note?.trim() || null,
        p.l.parcel ? 1 : 0,
        waiterId,
        now,
      );
    }
    return { round, added: prepared.length };
  });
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

export function markReady(d: DB, lineId: string, now = Date.now()) {
  return tx(d, () => {
    const l = line(d, lineId);
    if (l.status !== "queued") throw new ShopError("bad_state", "not waiting");
    run(d, "update lines set status = 'ready', ready_at = ? where id = ?", now, lineId);
  });
}

// a whole pile or ticket at once. anything already done or cancelled in the meantime
// is skipped rather than failing the lot
export function markReadyMany(d: DB, lineIds: string[], now = Date.now()) {
  return tx(d, () => {
    const done: string[] = [];
    for (const id of new Set(lineIds)) {
      const r = run(d, "update lines set status = 'ready', ready_at = ? where id = ? and status = 'queued'", now, id);
      if (Number(r.changes) > 0) done.push(id);
    }
    return done;
  });
}

export function undoReady(d: DB, lineId: string) {
  return tx(d, () => {
    const l = line(d, lineId);
    if (l.status !== "ready") throw new ShopError("bad_state", "not ready");
    run(d, "update lines set status = 'queued', ready_at = null where id = ?", lineId);
  });
}

function pendingQty(d: DB, lineId: string) {
  return one(d, "select coalesce(sum(qty), 0) q from cancels where line_id = ? and status = 'pending'", lineId)!.q as number;
}

export function markServed(d: DB, lineId: string, by: number, now = Date.now()) {
  return tx(d, () => {
    const l = line(d, lineId);
    if (l.status !== "ready") throw new ShopError("bad_state", "not ready");
    // the kitchen still has to answer a cancel on this one, don't let it walk out
    if (pendingQty(d, lineId) > 0) throw new ShopError("cancel_pending", "cancel waiting for kitchen");
    run(d, "update lines set status = 'served', served_at = ?, served_by = ? where id = ?", now, by, lineId);
  });
}

export function askCancel(d: DB, lineId: string, qty: number, by: number, now = Date.now()) {
  return tx(d, () => {
    const l = line(d, lineId);
    if (l.status !== "queued" && l.status !== "ready") throw new ShopError("bad_state", "can't cancel this one here");
    const left = liveQty(d, lineId) - pendingQty(d, lineId);
    if (!Number.isInteger(qty) || qty < 1 || qty > left) throw new ShopError("bad_qty", "bad quantity");
    const r = run(d, "insert into cancels (line_id, qty, asked_by, asked_at) values (?, ?, ?, ?)", lineId, qty, by, now);
    return Number(r.lastInsertRowid);
  });
}

export function decideCancel(d: DB, cancelId: number, accept: boolean, by: number, now = Date.now()) {
  return tx(d, () => {
    const c = one(d, "select * from cancels where id = ?", cancelId);
    if (!c) throw new ShopError("no_cancel", "not found");
    if (c.status !== "pending") return;
    // once it has gone out to the table it can't come off here, that's the cashier's call
    const l = line(d, c.line_id as string);
    if (l.status !== "queued" && l.status !== "ready") accept = false;
    run(d, "update cancels set status = ?, decided_by = ?, decided_at = ? where id = ?", accept ? "accepted" : "refused", by, now, cancelId);
    if (accept && liveQty(d, c.line_id as string) <= 0) {
      run(d, "update lines set status = 'cancelled' where id = ?", c.line_id as string);
    }
  });
}

export function setSoldOut(d: DB, itemId: number, soldOut: boolean) {
  run(d, "update items set sold_out = ? where id = ?", soldOut ? 1 : 0, itemId);
}

// two groups at one table get their own orders: 1က, 1ခ, ...
const parts = ["က", "ခ", "ဂ", "ဃ", "င", "စ", "ဆ", "ဇ", "ဈ", "ည"];

export function splitTab(d: DB, tabId: number, waiterId: number, now = Date.now()) {
  return tx(d, () => {
    const tab = one(d, "select b.table_id, b.status, b.part, t.kind from tabs b join tables t on t.id = b.table_id where b.id = ?", tabId);
    if (!tab || tab.status !== "open") throw new ShopError("tab_closed", "table is not open");
    if (tab.kind !== "table") throw new ShopError("no_split", "takeaway can't be split");
    const tableId = tab.table_id as number;
    if (!tab.part) run(d, "update tabs set part = ? where id = ?", freePart(d, tableId, now), tabId);
    const next = freePart(d, tableId, now);
    return Number(run(d, "insert into tabs (table_id, waiter_id, opened_at, part) values (?, ?, ?, ?)", tableId, waiterId, now, next).lastInsertRowid);
  });
}

// a letter stays with its group until they leave, even if the other group goes first,
// so tickets already on the counter don't change name. skip letters used here in the
// last few hours too, or the counter's done list could show two different 1က
function freePart(d: DB, tableId: number, now: number) {
  const taken = (since: number) =>
    new Set(
      (
        d
          .prepare("select part from tabs where table_id = ? and part is not null and (status = 'open' or closed_at > ?)")
          .all(tableId, since) as { part: string }[]
      ).map((r) => r.part),
    );
  const recent = taken(now - 6 * 3600_000);
  const open = taken(now);
  const next = parts.find((p) => !recent.has(p)) ?? parts.find((p) => !open.has(p));
  if (!next) throw new ShopError("too_many", "too many parts");
  return next;
}

export function setOptionSoldOut(d: DB, optionId: number, soldOut: boolean) {
  run(d, "update options set sold_out = ? where id = ?", soldOut ? 1 : 0, optionId);
}

export function setTabNote(d: DB, tabId: number, note: string | null) {
  run(d, "update tabs set note = ? where id = ?", note?.trim() || null, tabId);
}

function retireTakeaway(d: DB, tableId: number) {
  run(d, "update tables set active = 0 where id = ? and kind = 'takeaway'", tableId);
}

export function moveTab(d: DB, tabId: number, toTableId: number) {
  return tx(d, () => {
    const tab = one(d, "select table_id, status from tabs where id = ?", tabId);
    if (!tab || tab.status !== "open") throw new ShopError("tab_closed", "table is not open");
    if (openTabFor(d, toTableId)) throw new ShopError("table_busy", "that table is taken");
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
  });
}

export function closeTab(d: DB, tabId: number, now = Date.now()) {
  return tx(d, () => {
    const tab = one(d, "select status from tabs where id = ?", tabId);
    if (!tab || tab.status !== "open") throw new ShopError("tab_closed", "table is not open");
    const waiting = one(d, "select count(*) c from lines where tab_id = ? and status in ('queued','ready')", tabId)!.c as number;
    if (waiting > 0) throw new ShopError("not_done", "food still coming", waiting);
    run(d, "update tabs set status = 'closed', closed_at = ? where id = ?", now, tabId);
    const t = one(d, "select table_id from tabs where id = ?", tabId);
    if (t) retireTakeaway(d, t.table_id as number);
  });
}

export function stationOfLine(d: DB, lineId: string) {
  return line(d, lineId).station as Station;
}

export function stationOfCancel(d: DB, cancelId: number) {
  const r = one(d, "select l.station from cancels c join lines l on l.id = c.line_id where c.id = ?", cancelId);
  if (!r) throw new ShopError("no_cancel", "not found");
  return r.station as Station;
}

export function stationOfItem(d: DB, itemId: number) {
  const r = one(d, "select c.station from items i join categories c on c.id = i.category_id where i.id = ?", itemId);
  if (!r) throw new ShopError("no_item", "item not found");
  return r.station as Station;
}

export function stationOfOption(d: DB, optionId: number) {
  const r = one(d, "select c.station from options o join option_groups g on g.id = o.group_id join items i on i.id = g.item_id join categories c on c.id = i.category_id where o.id = ?", optionId);
  if (!r) throw new ShopError("no_option", "option not found");
  return r.station as Station;
}
