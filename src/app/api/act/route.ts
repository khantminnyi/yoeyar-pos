import { me, shopDb, type Role } from "@/lib/auth";
import { changed } from "@/lib/bus";
import * as shop from "@/lib/shop";

type Act =
  | { type: "open"; tableId: number }
  | { type: "takeaway" }
  | { type: "send"; tabId: number; lines: shop.NewLine[] }
  | { type: "ready"; lineId: string }
  | { type: "unready"; lineId: string }
  | { type: "readyMany"; lineIds: string[] }
  | { type: "served"; lineId: string }
  | { type: "askCancel"; lineId: string; qty: number }
  | { type: "decideCancel"; cancelId: number; accept: boolean }
  | { type: "soldOut"; itemId: number; soldOut: boolean }
  | { type: "note"; tabId: number; note: string | null }
  | { type: "move"; tabId: number; toTableId: number }
  | { type: "merge"; tabId: number; intoTabId: number }
  | { type: "close"; tabId: number }
  | { type: "split"; tabId: number }
  | { type: "optionSoldOut"; optionId: number; soldOut: boolean };

const floor: Role[] = ["waiter", "cashier", "owner"];
const kitchen: Role[] = ["food", "drink", "owner"];

const allowed: Record<Act["type"], Role[]> = {
  open: floor,
  takeaway: floor,
  send: floor,
  served: floor,
  askCancel: floor,
  note: floor,
  move: floor,
  merge: floor,
  // who can close is per person (owner always, others if ticked in the editor), checked below
  close: ["waiter", "cashier", "owner"],
  split: floor,
  optionSoldOut: kitchen,
  ready: kitchen,
  readyMany: kitchen,
  unready: kitchen,
  decideCancel: kitchen,
  soldOut: kitchen,
};

export async function POST(req: Request) {
  const who = await me();
  if (!who) return Response.json({ error: "login" }, { status: 401 });
  const a = (await req.json()) as Act;
  if (!allowed[a.type]?.includes(who.role))
    return Response.json({ error: "not_allowed" }, { status: 403 });

  const d = shopDb();
  try {
    if (
      a.type === "readyMany" &&
      (!Array.isArray(a.lineIds) ||
        a.lineIds.some((id) => typeof id !== "string"))
    )
      return Response.json({ error: "bad_request" }, { status: 400 });
    // a counter login only touches its own counter's things
    if (who.role === "food" || who.role === "drink") {
      if (
        a.type === "readyMany" &&
        a.lineIds.some((id) => shop.stationOfLine(d, id) !== who.role)
      )
        return Response.json({ error: "not_allowed" }, { status: 403 });
      const st =
        a.type === "readyMany"
          ? who.role
          : a.type === "ready" || a.type === "unready"
            ? shop.stationOfLine(d, a.lineId)
            : a.type === "decideCancel"
              ? shop.stationOfCancel(d, a.cancelId)
              : a.type === "soldOut"
                ? shop.stationOfItem(d, a.itemId)
                : a.type === "optionSoldOut"
                  ? shop.stationOfOption(d, a.optionId)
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
        out = shop.newTakeaway(d, who.id);
        break;
      case "send":
        out = shop.sendRound(d, a.tabId, who.id, a.lines);
        break;
      case "ready":
        shop.markReady(d, a.lineId);
        break;
      case "unready":
        shop.undoReady(d, a.lineId);
        break;
      case "readyMany":
        out = { done: shop.markReadyMany(d, a.lineIds) };
        break;
      case "served":
        shop.markServed(d, a.lineId, who.id);
        break;
      case "askCancel":
        out = { cancelId: shop.askCancel(d, a.lineId, a.qty, who.id) };
        break;
      case "decideCancel":
        shop.decideCancel(d, a.cancelId, a.accept, who.id);
        break;
      case "soldOut":
        shop.setSoldOut(d, a.itemId, a.soldOut);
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
      case "close":
        if (!who.canClose)
          return Response.json({ error: "not_allowed" }, { status: 403 });
        shop.closeTab(d, a.tabId);
        break;
      case "split":
        out = { tabId: shop.splitTab(d, a.tabId, who.id) };
        break;
      case "optionSoldOut":
        shop.setOptionSoldOut(d, a.optionId, a.soldOut);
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
