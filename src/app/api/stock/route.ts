import { me, sameOrigin, shopDb } from "@/lib/auth";
import { changed } from "@/lib/bus";
import { rangeBounds } from "@/lib/days";
import { once } from "@/lib/once";
import { ShopError } from "@/lib/shop";
import * as stock from "@/lib/stock";

const bad = (error: string, status = 400) => Response.json({ error }, { status });
const units = ["day", "week", "month"];

export async function GET(req: Request) {
  const w = await me();
  if (!w) return bad("login", 401);
  if (w.role !== "owner") return bad("not_allowed", 403);
  const q = new URL(req.url).searchParams;
  const d = shopDb();
  switch (q.get("v")) {
    case "list":
      return Response.json({ items: stock.stock(d) });
    case "item":
      return Response.json({ moves: stock.itemLog(d, Number(q.get("id"))) });
    case "log": {
      const r = rangeBounds(q.get("r"));
      return r ? Response.json(stock.log(d, r.from, r.to)) : bad("bad_range");
    }
    case "compare":
    case "period": {
      const unit = q.get("unit") as stock.Unit;
      if (!units.includes(unit)) return bad("bad_range");
      if (q.get("v") === "compare") return Response.json({ list: stock.compare(d, unit) });
      const at = Number(q.get("at"));
      return at > 0 && at <= Date.now() ? Response.json(stock.period(d, unit, at)) : bad("bad_range");
    }
    default:
      return bad("unknown view");
  }
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return bad("bad_origin", 403);
  const w = await me();
  if (!w) return bad("login", 401);
  if (w.role !== "owner") return bad("not_allowed", 403);
  const a = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof a !== "object" || a === null) return bad("bad_request");
  const d = shopDb();
  const body = { id: a.id, name: a.name, unit: a.unit, low: a.low, left: a.left, qty: a.qty, cost: a.cost, amount: a.amount, day: a.day };
  const work: Record<string, () => unknown> = {
    stockItem: () => stock.addItem(d, body, w.id),
    editItem: () => stock.editItem(d, body),
    hideItem: () => stock.hideItem(d, a.id),
    buy: () => stock.buy(d, body, w.id),
    use: () => stock.use(d, body, w.id),
    count: () => stock.count(d, body, w.id),
    cost: () => stock.addCost(d, body, w.id),
    removeStock: () => stock.remove(d, "stock_moves", a.id, w.id),
    removeCost: () => stock.remove(d, "costs", a.id, w.id),
  };
  const type = String(a.type);
  if (!Object.hasOwn(work, type)) return bad("unknown");
  try {
    once(req.headers.get("x-try"), w.id, work[type]);
    changed();
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof ShopError) return bad(e.code, 409);
    throw e;
  }
}
