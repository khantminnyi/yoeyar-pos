import { me, sameOrigin, shopDb } from "@/lib/auth";
import { changed } from "@/lib/bus";
import { getSettings, saveSettings } from "@/lib/settings";
import { ShopError } from "@/lib/shop";

export async function GET() {
  if (!(await me())) return Response.json({ error: "login" }, { status: 401 });
  return Response.json({ settings: getSettings(shopDb()) });
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "bad_origin" }, { status: 403 });
  const who = await me();
  if (!who) return Response.json({ error: "login" }, { status: 401 });
  if (who.role !== "owner") return Response.json({ error: "not_allowed" }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { settings?: unknown } | null;
  const d = shopDb();
  try {
    saveSettings(d, body?.settings);
    // open tills pick up the cash notes switch straight away
    changed();
    return Response.json({ settings: getSettings(d) });
  } catch (e) {
    if (e instanceof ShopError) return Response.json({ error: e.code, extra: e.extra }, { status: 400 });
    throw e;
  }
}
