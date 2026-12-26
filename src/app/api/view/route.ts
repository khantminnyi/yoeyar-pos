import { createHash } from "node:crypto";
import { me, shopDb } from "@/lib/auth";
import { dayHistory } from "@/lib/history";
import { getSettings } from "@/lib/settings";
import * as views from "@/lib/views";
import { dayStart, type Station } from "@/lib/shop";

export async function GET(req: Request) {
  const res = await view(req);
  if (!res.ok) return res;
  // every tablet asks again after every change, and mostly nothing it shows is different.
  // then only this mark goes over the wifi, not the whole menu
  const body = await res.text();
  const tag = `"${createHash("sha1").update(body).digest("base64url")}"`;
  const headers = { etag: tag, "cache-control": "private, no-cache", "content-type": "application/json" };
  if (req.headers.get("if-none-match")?.replace(/^W\//, "") === tag) return new Response(null, { status: 304, headers });
  return new Response(body, { headers });
}

async function view(req: Request) {
  const who = await me();
  if (!who) return Response.json({ error: "login" }, { status: 401 });
  const d = shopDb();
  const q = new URL(req.url).searchParams;

  switch (q.get("v")) {
    case "board":
      return Response.json({ tables: views.board(d), ready: views.ready(d), decided: views.decisions(d, who.id) });
    case "tab": {
      const t = views.tab(d, Number(q.get("id")));
      // only people who take money get the ways to pay
      return t
        ? Response.json({
            tab: t,
            ready: views.ready(d),
            decided: views.decisions(d, who.id),
            methods: who.canClose ? views.payMethods(d) : [],
            cashNotes: getSettings(d).cashNotes,
          })
        : Response.json({ error: "closed" }, { status: 404 });
    }
    case "history": {
      if (who.role !== "owner") return Response.json({ error: "not_allowed" }, { status: 403 });
      // any moment in the day will do, it's rounded to that day's 5am
      const day = dayStart(Number(q.get("day")) || Date.now());
      return Response.json({ day, today: dayStart(), visits: dayHistory(d, day) });
    }
    case "kitchen": {
      const asked = q.get("station") === "drink" ? "drink" : "food";
      const st: Station = who.role === "food" || who.role === "drink" ? who.role : asked;
      return Response.json(views.kitchen(d, st));
    }
    case "paid":
      if (!who.canClose) return Response.json({ error: "not_allowed" }, { status: 403 });
      return Response.json({ paid: views.paidSince(d, dayStart()), methods: views.payMethods(d), showTotals: who.role !== "waiter" });
      // a waiter allowed to close sees each bill to fix a mistake, just not the day's totals laid out
    case "paidbill": {
      if (!who.canClose) return Response.json({ error: "not_allowed" }, { status: 403 });
      const bill = views.paidBill(d, Number(q.get("id")), dayStart());
      return bill ? Response.json({ bill }) : Response.json({ error: "no_bill" }, { status: 404 });
    }
    case "menu":
      return Response.json(views.menu(d));
    default:
      return Response.json({ error: "unknown view" }, { status: 400 });
  }
}
