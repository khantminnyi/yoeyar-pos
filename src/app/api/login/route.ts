import { logIn, homeFor } from "@/lib/auth";

export async function POST(req: Request) {
  const { staffId, pin } = (await req.json()) as { staffId: number; pin: string };
  const who = await logIn(Number(staffId), String(pin ?? ""));
  if (!who) return Response.json({ error: "wrong_pin" }, { status: 401 });
  return Response.json({ go: homeFor(who.role) });
}
