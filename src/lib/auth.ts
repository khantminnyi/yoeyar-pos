import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies, headers } from "next/headers";
import { db } from "./db";
import { seed } from "./seed";

export type Role = "waiter" | "food" | "drink" | "cashier" | "owner";
export type Me = { id: number; name: string; role: Role; canClose: boolean };

const COOKIE = "yy";

const g = globalThis as unknown as { shopReady?: boolean; shopSecret?: string };

export function shopDb() {
  const d = db();
  if (!g.shopReady) {
    seed(d);
    g.shopReady = true;
  }
  return d;
}

function secret() {
  if (g.shopSecret) return g.shopSecret;
  if (process.env.SHOP_SECRET) return (g.shopSecret = process.env.SHOP_SECRET);
  const file = path.join(process.cwd(), "data", "secret");
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, crypto.randomBytes(32).toString("hex"));
  }
  return (g.shopSecret = fs.readFileSync(file, "utf8").trim());
}

const sign = (v: string) => crypto.createHmac("sha256", secret()).update(v).digest("base64url");

// only the owner gets in from outside. waiters and kitchen have to be on the
// shop wifi, which means no tunnel header and a local address in the url
const localHost = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|[^.]+\.local$)/;
export async function isRemote() {
  const h = await headers();
  if (h.has("cf-connecting-ip")) return true;
  return !localHost.test(h.get("host") ?? "");
}

// 5 wrong pins locks that person for a minute
const tries = new Map<number, { n: number; until: number }>();

export async function me(): Promise<Me | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [id, sig] = raw.split(".");
  if (!id || !sig || sign(id) !== sig) return null;
  const s = shopDb().prepare("select id, name, role, can_close from staff where id = ? and active = 1").get(Number(id)) as
    | { id: number; name: string; role: Role; can_close: number }
    | undefined;
  if (!s) return null;
  if (s.role !== "owner" && (await isRemote())) return null;
  return { id: s.id, name: s.name, role: s.role, canClose: s.role === "owner" || !!s.can_close };
}

export async function logIn(staffId: number, pin: string): Promise<Me | null> {
  const t = tries.get(staffId);
  if (t && t.until > Date.now()) return null;
  const s = shopDb().prepare("select id, name, role, pin, can_close from staff where id = ? and active = 1").get(staffId) as
    | (Me & { pin: string; can_close: number })
    | undefined;
  if (!s || s.pin !== pin) {
    const n = (t?.n ?? 0) + 1;
    tries.set(staffId, { n: n >= 5 ? 0 : n, until: n >= 5 ? Date.now() + 60_000 : 0 });
    return null;
  }
  tries.delete(staffId);
  if (s.role !== "owner" && (await isRemote())) return null;
  (await cookies()).set(COOKIE, `${s.id}.${sign(String(s.id))}`, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 60,
  });
  return { id: s.id, name: s.name, role: s.role, canClose: s.role === "owner" || !!s.can_close };
}

export async function logOut() {
  (await cookies()).delete(COOKIE);
}

export function homeFor(role: Role) {
  if (role === "food" || role === "drink") return "/kitchen";
  return "/tables";
}
