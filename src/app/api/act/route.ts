import { me, sameOrigin, shopDb, type Role } from "@/lib/auth";
import { changed } from "@/lib/bus";
import { once } from "@/lib/once";
import * as shop from "@/lib/shop";

type Act =
  | { type: "open"; tableId: number }
  | { type: "takeaway" }
  | { type: "send"; tabId: number; lines: shop.NewLine[] }
  | { type: "ready"; lineId: string }
  | { type: "unready"; lineId: string }
  | { type: "readyMany"; lineIds: string[] }
  | { type: "served"; lineId: string }
  | { type: "servedMany"; lineIds: string[] }
  | { type: "unserve"; lineId: string }
  | { type: "takeOff"; lineId: string; qty: number; why: string | null }
  | { type: "used"; lineId: string; used: number }
  | { type: "undoTakeOff"; cancelId: number }
  | { type: "askCancel"; lineId: string; qty: number }
  | { type: "askChange"; lineId: string; was: number; to: shop.NewLine }
  | { type: "decideCancel"; cancelId: number; accept: boolean }
  | { type: "mark"; itemIds: number[]; optionIds: number[]; as: shop.Mark }
  | { type: "note"; tabId: number; note: string | null }
  | { type: "move"; tabId: number; toTableId: number }
  | { type: "merge"; tabId: number; intoTabId: number }
  | { type: "join" | "unjoin"; tabId: number; tableId: number }
  | { type: "close"; tabId: number; methodId: number | null; expect: number }
  | { type: "reopen"; tabId: number }
  | { type: "changePay"; tabId: number; methodId: number }
  | { type: "split"; tabId: number };

const floor: Role[] = ["waiter", "cashier", "owner"];
const kitchen: Role[] = ["food", "drink", "owner"];

const allowed: Record<Act["type"], Role[]> = {
  open: floor,
  takeaway: floor,
  send: floor,
  served: floor,
  servedMany: floor,
  unserve: floor,
  // whoever clears the table counts what went back
  used: floor,
  takeOff: ["cashier", "owner"],
  undoTakeOff: ["cashier", "owner"],
  askCancel: floor,
  askChange: floor,
  note: floor,
  move: floor,
  merge: floor,
  join: floor,
  unjoin: floor,
  // who can close is per person (owner always, others if ticked in the editor), checked below
  close: ["waiter", "cashier", "owner"],
  reopen: ["waiter", "cashier", "owner"],
  changePay: ["waiter", "cashier", "owner"],
  split: floor,
  ready: kitchen,
  readyMany: kitchen,
  unready: kitchen,
  // the cashier sits by the counter and can answer for it when the counter tablet is off
  decideCancel: [...kitchen, "cashier"],
  mark: kitchen,
};

class Bad extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const id = (v: unknown) => {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 1) throw new Bad();
  return v;
};
const qty = (v: unknown, max = 99) => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > max) throw new Bad();
  return v;
};
// 99 plates of 50 pieces, a sent line counts pieces
const SENT_MAX = 99 * 50;
const flag = (v: unknown) => {
  if (typeof v !== "boolean") throw new Bad();
  return v;
};
const text = (v: unknown, max: number) => {
  if (typeof v !== "string") throw new Bad();
  return v.trim().slice(0, max);
};
const maybeText = (v: unknown, max: number) => (v === null || v === undefined ? null : text(v, max) || null);
const key = (v: unknown) => {
  if (typeof v !== "string" || !/^[\w-]{1,64}$/.test(v)) throw new Bad();
  return v;
};
const list = <T,>(v: unknown, max: number, one: (x: unknown) => T) => {
  if (!Array.isArray(v) || v.length > max) throw new Bad();
  return v.map(one);
};

function newLine(v: unknown): shop.NewLine {
  if (!isObj(v)) throw new Bad();
  return {
    id: key(v.id),
    itemId: id(v.itemId),
    qty: qty(v.qty),
    optionIds: list(v.optionIds, 30, id),
    note: maybeText(v.note, 200),
    parcel: v.parcel === undefined ? false : flag(v.parcel),
  };
}

function parse(b: unknown): Act {
  if (!isObj(b) || typeof b.type !== "string" || !Object.hasOwn(allowed, b.type)) throw new Bad();
  switch (b.type as Act["type"]) {
    case "open":
      return { type: "open", tableId: id(b.tableId) };
    case "takeaway":
      return { type: "takeaway" };
    case "send":
      return { type: "send", tabId: id(b.tabId), lines: list(b.lines, 60, newLine) };
    case "ready":
    case "unready":
    case "served":
    case "unserve":
      return { type: b.type, lineId: key(b.lineId) } as Act;
    case "readyMany":
    case "servedMany":
      return { type: b.type, lineIds: list(b.lineIds, 200, key) } as Act;
    case "askCancel":
      return { type: "askCancel", lineId: key(b.lineId), qty: qty(b.qty, SENT_MAX) };
    case "askChange":
      return { type: "askChange", lineId: key(b.lineId), was: qty(b.was, SENT_MAX), to: newLine(b.to) };
    case "takeOff":
      return { type: "takeOff", lineId: key(b.lineId), qty: qty(b.qty, SENT_MAX), why: maybeText(b.why, 120) };
    case "used":
      return { type: "used", lineId: key(b.lineId), used: b.used === 0 ? 0 : id(b.used) };
    case "undoTakeOff":
      return { type: "undoTakeOff", cancelId: id(b.cancelId) };
    case "decideCancel":
      return { type: "decideCancel", cancelId: id(b.cancelId), accept: flag(b.accept) };
    case "mark": {
      let as: shop.Mark;
      if (b.as === "ok" || b.as === "out") as = b.as;
      else if (isObj(b.as)) as = { slow: qty(b.as.slow, 180) };
      else throw new Bad();
      return { type: "mark", itemIds: list(b.itemIds, 500, id), optionIds: list(b.optionIds, 500, id), as };
    }
    case "note":
      return { type: "note", tabId: id(b.tabId), note: maybeText(b.note, 200) };
    case "move":
      return { type: "move", tabId: id(b.tabId), toTableId: id(b.toTableId) };
    case "join":
    case "unjoin":
      return { type: b.type as "join" | "unjoin", tabId: id(b.tabId), tableId: id(b.tableId) };
    case "merge":
      return { type: "merge", tabId: id(b.tabId), intoTabId: id(b.intoTabId) };
    case "close": {
      if (typeof b.expect !== "number" || !Number.isSafeInteger(b.expect) || b.expect < 0) throw new Bad();
      return { type: "close", tabId: id(b.tabId), methodId: b.methodId === null ? null : id(b.methodId), expect: b.expect };
    }
    case "reopen":
    case "split":
      return { type: b.type, tabId: id(b.tabId) } as Act;
    case "changePay":
      return { type: "changePay", tabId: id(b.tabId), methodId: id(b.methodId) };
  }
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "bad_origin" }, { status: 403 });
  const who = await me();
  if (!who) return Response.json({ error: "login" }, { status: 401 });
  let a: Act;
  try {
    a = parse(await req.json());
  } catch (e) {
    if (e instanceof Bad || e instanceof SyntaxError) return Response.json({ error: "bad_request" }, { status: 400 });
    throw e;
  }
  if (!allowed[a.type].includes(who.role)) return Response.json({ error: "not_allowed" }, { status: 403 });

  const d = shopDb();
  const key = req.headers.get("x-try");
  try {
    // a counter login only touches its own counter's things
    if (who.role === "food" || who.role === "drink") {
      if (
        (a.type === "readyMany" && a.lineIds.some((id) => shop.stationOfLine(d, id) !== who.role)) ||
        (a.type === "mark" &&
          (a.itemIds.some((id) => shop.stationOfItem(d, id) !== who.role) || a.optionIds.some((id) => shop.stationOfOption(d, id) !== who.role)))
      )
        return Response.json({ error: "not_allowed" }, { status: 403 });
      const st =
        a.type === "readyMany"
          ? who.role
          : a.type === "ready" || a.type === "unready"
            ? shop.stationOfLine(d, a.lineId)
            : a.type === "decideCancel"
              ? shop.stationOfCancel(d, a.cancelId)
              : who.role;
      if (st !== who.role)
        return Response.json({ error: "not_allowed" }, { status: 403 });
    }

    let out: unknown = null;
    switch (a.type) {
      case "open":
        out = { tabId: shop.openTable(d, a.tableId, who.id) };
        break;
      case "takeaway":
        out = once(key, who.id, () => shop.newTakeaway(d, who.id));
        break;
      case "send":
        out = shop.sendRound(d, a.tabId, who.id, a.lines);
        break;
      // one portion. a lost reply tapped again must not take a second one
      case "ready":
        out = once(key, who.id, () => ({ done: [shop.markReadyOne(d, a.lineId, who.id)] }));
        break;
      case "unready":
        out = { lineId: shop.undoReady(d, a.lineId) };
        break;
      case "readyMany":
        out = { done: shop.markReadyMany(d, a.lineIds, who.id) };
        break;
      case "served":
        shop.markServed(d, a.lineId, who.id);
        break;
      case "servedMany":
        out = { done: shop.markServedMany(d, a.lineIds, who.id) };
        break;
      case "unserve":
        shop.unserve(d, a.lineId);
        break;
      case "takeOff":
        out = once(key, who.id, () => ({ cancelId: shop.takeOff(d, a.lineId, a.qty, a.why, who.id) }));
        break;
      case "used":
        shop.countUsed(d, a.lineId, a.used, who.id);
        break;
      case "undoTakeOff":
        shop.undoTakeOff(d, a.cancelId, who.id);
        break;
      case "askCancel":
        out = once(key, who.id, () => ({ cancelId: shop.askCancel(d, a.lineId, a.qty, who.id) }));
        break;
      case "askChange":
        out = once(key, who.id, () => ({ cancelId: shop.askChange(d, a.lineId, a.was, a.to, who.id) }));
        break;
      case "decideCancel":
        shop.decideCancel(d, a.cancelId, a.accept, who.id);
        break;
      case "mark":
        out = shop.markItems(d, a.itemIds, a.optionIds, a.as);
        break;
      case "note":
        shop.setTabNote(d, a.tabId, a.note);
        break;
      case "move":
        shop.moveTab(d, a.tabId, a.toTableId);
        break;
      case "merge":
        shop.mergeTab(d, a.tabId, a.intoTabId);
        break;
      case "join":
        shop.joinTable(d, a.tabId, a.tableId);
        break;
      case "unjoin":
        shop.unjoinTable(d, a.tabId, a.tableId);
        break;
      case "close":
      case "reopen":
      case "changePay":
        // anyone can let go of a table that was opened by mistake, there's no money in it
        if (
          !who.canClose &&
          !(a.type === "close" && a.methodId === null && shop.billTotal(d, a.tabId) === 0)
        )
          return Response.json({ error: "not_allowed" }, { status: 403 });
        if (a.type === "close")
          shop.closeTab(d, a.tabId, { methodId: a.methodId, expect: a.expect }, who.id);
        else if (a.type === "reopen") shop.reopenTab(d, a.tabId, who.id);
        else shop.changePayMethod(d, a.tabId, a.methodId, who.id);
        break;
      case "split":
        out = once(key, who.id, () => ({ tabId: shop.splitTab(d, a.tabId, who.id) }));
        break;
    }
    changed();
    return Response.json({ ok: true, ...(out as object) });
  } catch (e) {
    if (e instanceof shop.ShopError) {
      return Response.json(
        { error: e.code, extra: e.extra ?? null },
        { status: 409 },
      );
    }
    throw e;
  }
}
