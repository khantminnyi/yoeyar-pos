import { me, shopDb } from "@/lib/auth";
import * as views from "@/lib/views";
import type { Station } from "@/lib/shop";

export async function GET(req: Request) {
  const who = await me();
  if (!who) return Response.json({ error: "login" }, { status: 401 });
  const d = shopDb();
  const q = new URL(req.url).searchParams;

  switch (q.get("v")) {
    case "board":
      return Response.json({ tables: views.board(d), ready: views.ready(d), decided: views.decisions(d, who.id) });
    case "tab": {
      const t = views.tab(d, Number(q.get("id")));
      return t ? Response.json({ tab: t, ready: views.ready(d), decided: views.decisions(d, who.id) }) : Response.json({ error: "closed" }, { status: 404 });
    }
    case "kitchen": {
      const asked = q.get("station") === "drink" ? "drink" : "food";
      const st: Station = who.role === "food" || who.role === "drink" ? who.role : asked;
      return Response.json(views.kitchen(d, st));
    }
    case "menu":
      return Response.json(views.menu(d));
    default:
      return Response.json({ error: "unknown view" }, { status: 400 });
  }
}
