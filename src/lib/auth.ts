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
const byte = "(25[0-5]|2[0-4]\\d|1?\\d?\\d)";
const localHost = new RegExp(
  `^(localhost|127(\\.${byte}){3}|10(\\.${byte}){3}|192\\.168(\\.${byte}){2}|172\\.(1[6-9]|2\\d|3[01])(\\.${byte}){2}|[a-z0-9-]+\\.local)(:\\d+)?$`,
  "i",
);
export async function isRemote() {
  const h = await headers();
  if (h.has("cf-connecting-ip")) return true;
  return !localHost.test(h.get("host") ?? "");
}

// the cookie signs the id together with the current pin, so a changed pin or a deactivated
// person stops working at once without keeping a session list
const cookieSig = (id: number, pin: string) => sign(`${id}:${pin}`);

function sameSig(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// posts from another site carry an Origin that isn't ours. no Origin (curl, same-site navigation) passes
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (origin === null) return true;
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

// 5 wrong pins locks that person. on the shop wifi that's a minute. from outside it grows
// 1, 5, 30 minutes and then a day, a 4 digit pin doesn't last long against patient guessing. outside tries are counted apart so nobody can lock the owner out in the shop
type Tries = { n: number; until: number; level: number; last: number };
const tries = new Map<string, Tries>();
const remoteLocks = [60_000, 5 * 60_000, 30 * 60_000, 24 * 3600_000];

export async function me(): Promise<Me | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [id, sig] = raw.split(".");
  if (!id || !sig) return null;
  const s = shopDb().prepare("select id, name, role, pin, can_close from staff where id = ? and active = 1").get(Number(id)) as
    | { id: number; name: string; role: Role; pin: string; can_close: number }
    | undefined;
  if (!s || !sameSig(cookieSig(s.id, s.pin), sig)) return null;
  if (s.role !== "owner" && (await isRemote())) return null;
  return { id: s.id, name: s.name, role: s.role, canClose: s.role === "owner" || !!s.can_close };
}

export type LogIn = { me: Me } | { error: "wrong_pin" } | { error: "remote" } | { error: "locked"; secs: number };

export async function logIn(staffId: number, pin: string, now = Date.now()): Promise<LogIn> {
  const remote = await isRemote();
  const key = `${staffId}:${remote ? "r" : "l"}`;
  const t = tries.get(key);
  if (t && t.until > now) return { error: "locked", secs: Math.ceil((t.until - now) / 1000) };
  const s = shopDb().prepare("select id, name, role, pin, can_close from staff where id = ? and active = 1").get(staffId) as
    | (Me & { pin: string; can_close: number })
    | undefined;
  if (!s) return { error: "wrong_pin" };
  // told before the pin is checked so remote guesses don't count and don't leak anything
  if (s.role !== "owner" && remote) return { error: "remote" };
  if (!sameSig(sign(`pin:${s.pin}`), sign(`pin:${pin}`))) {
    // a few quiet days forgive old strikes
    const old = t && now - t.last < 72 * 3600_000 ? t : undefined;
    const n = (old?.n ?? 0) + 1;
    if (n < 5) {
      tries.set(key, { n, until: 0, level: old?.level ?? 0, last: now });
      return { error: "wrong_pin" };
    }
    const wait = remote ? remoteLocks[Math.min(old?.level ?? 0, remoteLocks.length - 1)] : 60_000;
    tries.set(key, { n: 0, until: now + wait, level: remote ? (old?.level ?? 0) + 1 : 0, last: now });
    return { error: "locked", secs: wait / 1000 };
  }
  tries.delete(key);
  await remember(s);
  return { me: { id: s.id, name: s.name, role: s.role, canClose: s.role === "owner" || !!s.can_close } };
}

async function remember(s: { id: number; pin: string }) {
  (await cookies()).set(COOKIE, `${s.id}.${cookieSig(s.id, s.pin)}`, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 60,
  });
}

// the desktop icon (scripts/open-shop.mjs) leaves a key in data/ and opens the browser with it.
// whoever can write that file is sitting at the laptop already. works once, for a minute
export function takeOpenKey(key: string | null, file = path.join(process.cwd(), "data", "open-key"), now = Date.now()) {
  if (!key || !fs.existsSync(file)) return false;
  const saved = fs.readFileSync(file, "utf8").trim();
  const fresh = saved.length >= 32 && now - fs.statSync(file).mtimeMs < 60_000;
  // a wrong key leaves it alone, or anyone on the wifi could keep the icon from working
  if (fresh && !sameSig(saved, key)) return false;
  fs.rmSync(file);
  return fresh;
}

export async function logInOwnerHere() {
  const s = shopDb().prepare("select id, pin from staff where role = 'owner' and active = 1 order by id limit 1").get() as { id: number; pin: string } | undefined;
  if (s) await remember(s);
  return !!s;
}

export async function logOut() {
  (await cookies()).delete(COOKIE);
}

export function homeFor(role: Role) {
  if (role === "food" || role === "drink") return "/kitchen";
  return "/tables";
}
