import { me, sameOrigin, shopDb } from "@/lib/auth";
import { changed } from "@/lib/bus";
import * as days from "@/lib/days";
import { once } from "@/lib/once";
import { dayStart, ShopError } from "@/lib/shop";

const denied = () => Response.json({ error: "not_allowed" }, { status: 403 });

// the drawer is for the cashier and the owner. history is the owner's
const allowed = (role: string, ownerOnly: boolean) => role === "owner" || (!ownerOnly && role === "cashier");

let longStats: { from: number; to: number; at: number; out: unknown } | null = null;

export async function GET(req: Request) {
  const w = await me();
  if (!w) return Response.json({ error: "login" }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const v = q.get("v") ?? "today";
  if (!allowed(w.role, v !== "today")) return denied();
  const d = shopDb();

  switch (v) {
    case "today": {
      const t = days.today(d);
      // what was changed on bills is for the owner's eyes only
      const log = w.role === "owner" ? days.logTotals(days.billLog(d, t.start, t.start + days.DAY)) : null;
      return Response.json({ ...t, isOwner: w.role === "owner", log });
    }
    case "bill": {
      const lines = days.billLines(d, Number(q.get("id")));
      return lines ? Response.json({ lines }) : Response.json({ error: "no_bill" }, { status: 404 });
    }
    case "day": {
      const start = Number(q.get("start"));
      if (!Number.isInteger(start) || dayStart(start) !== start) return Response.json({ error: "bad_day" }, { status: 400 });
      return Response.json(days.dayDetail(d, start));
    }
    case "staff": {
      const r = days.rangeBounds(q.get("r"));
      if (!r) return Response.json({ error: "bad_range" }, { status: 400 });
      if (q.get("r") === "today") return Response.json(days.staffStats(d, r.from, r.to));
      // the open screen asks again after every order. a whole month is slow to add up and barely moves in a minute
      if (longStats?.from !== r.from || longStats.to !== r.to || Date.now() - longStats.at > 60_000)
        longStats = { ...r, at: Date.now(), out: days.staffStats(d, r.from, r.to) };
      return Response.json(longStats.out);
    }
    case "range":
    case "csv": {
      const r = days.rangeBounds(q.get("r"));
      if (!r) return Response.json({ error: "bad_range" }, { status: 400 });
      if (v === "range") return Response.json(days.range(d, r.from, r.to));
      return new Response(days.csv(d, r.from, r.to), {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="${days.csvName(r.from, r.to)}"`,
          "cache-control": "no-store",
        },
      });
    }
    default:
      return Response.json({ error: "unknown view" }, { status: 400 });
  }
}

type Act =
  | { type: "opening"; cash: number }
  | { type: "addMove"; amount: number; out: boolean; note: string }
  | { type: "removeMove"; id: number }
  | { type: "close"; start: number; counted: number; note?: string | null }
  | { type: "reopen"; start: number };

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "bad_origin" }, { status: 403 });
  const w = await me();
  if (!w) return Response.json({ error: "login" }, { status: 401 });
  const body: unknown = await req.json().catch(() => null);
  if (typeof body !== "object" || body === null) return Response.json({ error: "bad_request" }, { status: 400 });
  const a = body as Act;
  if (!allowed(w.role, a.type === "reopen")) return denied();
  const d = shopDb();
  try {
    let out: unknown = null;
    switch (a.type) {
      case "opening":
        days.setOpening(d, a.cash, w.id);
        break;
      case "addMove":
        once(req.headers.get("x-try"), w.id, () => days.addMove(d, a, w.id));
        break;
      case "removeMove":
        days.removeMove(d, a.id, w.id);
        break;
      case "close":
        out = days.closeDay(d, a.start, a.counted, a.note, w.id);
        break;
      case "reopen":
        days.reopenDay(d, a.start);
        break;
      default:
        return Response.json({ error: "unknown" }, { status: 400 });
    }
    changed();
    return Response.json(out ?? { ok: true });
  } catch (e) {
    if (e instanceof ShopError) return Response.json({ error: e.code, extra: e.extra }, { status: 409 });
    throw e;
  }
}
