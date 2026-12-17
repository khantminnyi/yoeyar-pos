import { logIn, homeFor, sameOrigin } from "@/lib/auth";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "bad_origin" }, { status: 403 });
  // no login needed to get here, so don't read whatever size they send
  if (!(Number(req.headers.get("content-length")) <= 1000)) return Response.json({ error: "bad_request" }, { status: 400 });
  const body = await req.json().catch(() => null);
  if (typeof body !== "object" || body === null) return Response.json({ error: "bad_request" }, { status: 400 });
  const { staffId, pin } = body as { staffId?: unknown; pin?: unknown };
  if (typeof staffId !== "number" || !Number.isSafeInteger(staffId) || typeof pin !== "string" || pin.length > 12)
    return Response.json({ error: "bad_request" }, { status: 400 });
  const r = await logIn(staffId, pin);
  if ("me" in r) return Response.json({ go: homeFor(r.me.role) });
  const status = r.error === "locked" ? 429 : r.error === "remote" ? 403 : 401;
  return Response.json(r, { status });
}
