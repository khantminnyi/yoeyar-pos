import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { DB } from "./db";
import { writeReports } from "./reports";

// only files that look exactly like this are ever listed, copied or deleted
export const NAME = /^shop-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})\.db$/;

const YANGON = 6.5 * 3600_000;
const HOUR = 3600_000;
const DAY = 86400_000;

export type Dirs = { local: string; extra?: string | null };
export type BackupFile = { name: string; size: number; at: number };
export type Problems = { local: string | null; extra: string | null };

const two = (n: number) => String(n).padStart(2, "0");

export function backupName(now: number) {
  const t = new Date(now + YANGON);
  return `shop-${t.getUTCFullYear()}-${two(t.getUTCMonth() + 1)}-${two(t.getUTCDate())}-${two(t.getUTCHours())}${two(t.getUTCMinutes())}.db`;
}

// the time lives in the name, file dates change when a stick is copied around
export function nameTime(name: string) {
  const m = NAME.exec(name);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  return Date.UTC(y, mo - 1, d, h, mi) - YANGON;
}

export function dirs(): Dirs {
  const file = process.env.SHOP_DB ?? path.join(process.cwd(), "data", "shop.db");
  return { local: path.join(path.dirname(file), "backups"), extra: process.env.SHOP_BACKUP_DIR?.trim() || null };
}

export function listBackups(dir: string): BackupFile[] {
  if (!fs.existsSync(dir)) return [];
  const out: BackupFile[] = [];
  for (const name of fs.readdirSync(dir)) {
    const at = nameTime(name);
    if (at === null) continue;
    const st = fs.statSync(path.join(dir, name));
    if (st.isFile()) out.push({ name, size: st.size, at });
  }
  return out.sort((a, b) => b.at - a.at);
}

// newest 12, newest of each of the last 30 days, newest of each of the last 12 months
export function keepers(files: BackupFile[], now: number) {
  const keep = new Set(files.filter((f) => f.at <= now + HOUR).slice(0, 12).map((f) => f.name));
  const today = Math.floor((now + YANGON) / DAY);
  const nowDate = new Date(now + YANGON);
  const thisMonth = nowDate.getUTCFullYear() * 12 + nowDate.getUTCMonth();
  const days = new Set<number>();
  const months = new Set<number>();
  for (const f of files) {
    const local = new Date(f.at + YANGON);
    const day = Math.floor((f.at + YANGON) / DAY);
    const month = local.getUTCFullYear() * 12 + local.getUTCMonth();
    if (today - day < 30 && !days.has(day)) {
      days.add(day);
      keep.add(f.name);
    }
    if (thisMonth - month < 12 && !months.has(month)) {
      months.add(month);
      keep.add(f.name);
    }
  }
  return keep;
}

export function prune(dir: string, now: number) {
  const files = listBackups(dir);
  const keep = keepers(files, now);
  for (const f of files) if (!keep.has(f.name)) fs.rmSync(path.join(dir, f.name));
}

export function integrity(file: string) {
  const d = new DatabaseSync(file, { readOnly: true });
  try {
    const rows = d.prepare("pragma integrity_check").all() as { integrity_check: string }[];
    return rows.length === 1 && rows[0].integrity_check === "ok";
  } finally {
    d.close();
  }
}

// a half-written file never has a real name: it is written as .part and renamed once it checks out
function copyAtomic(from: string, to: string) {
  const part = `${to}.part`;
  try {
    fs.copyFileSync(from, part);
    fs.renameSync(part, to);
  } catch (e) {
    fs.rmSync(part, { force: true });
    throw e;
  }
}

function extraProblem(extra: string) {
  try {
    if (!fs.statSync(extra).isDirectory()) return "not_a_folder";
  } catch {
    return "missing";
  }
  return null;
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function makeBackup(d: DB, where: Dirs, now = Date.now()): { name: string; problems: Problems } {
  const problems: Problems = { local: null, extra: null };
  fs.mkdirSync(where.local, { recursive: true });
  const name = backupName(now);
  const target = path.join(where.local, name);
  const part = `${target}.part`;
  try {
    fs.rmSync(part, { force: true });
    d.prepare("vacuum into ?").run(part);
    if (!integrity(part)) throw new Error("copy did not pass the integrity check");
    fs.renameSync(part, target);
  } catch (e) {
    fs.rmSync(part, { force: true });
    throw e;
  }
  prune(where.local, now);
  problems.extra = syncExtra(where, now);
  if (where.extra && !problems.extra) {
    try {
      writeReports(d, path.join(where.extra, "reports"), now);
    } catch (e) {
      problems.extra = msg(e);
    }
  }
  return { name, problems };
}

// puts the newest local copy in the second folder if it isn't there yet. returns the problem, if any
export function syncExtra(where: Dirs, now = Date.now()): string | null {
  if (!where.extra) return null;
  const bad = extraProblem(where.extra);
  if (bad) return bad;
  const newest = listBackups(where.local)[0];
  if (!newest) return null;
  try {
    const there = path.join(where.extra, newest.name);
    if (!fs.existsSync(there)) copyAtomic(path.join(where.local, newest.name), there);
    prune(where.extra, now);
    return null;
  } catch (e) {
    return msg(e);
  }
}

type State = { timer?: ReturnType<typeof setInterval>; problems: Problems; running: boolean };
const g = globalThis as unknown as { shopBackup?: State };
const state = (g.shopBackup ??= { problems: { local: null, extra: null }, running: false });

export const problems = () => state.problems;

export function backupNow(d: DB, where = dirs(), now = Date.now()) {
  try {
    const r = makeBackup(d, where, now);
    state.problems = r.problems;
    return r;
  } catch (e) {
    state.problems = { local: msg(e), extra: state.problems.extra };
    throw e;
  }
}

function check(d: DB, maxAge: number) {
  const where = dirs();
  // a laptop that once ran with a wrong clock leaves copies dated in the future, those can't count as fresh
  const newest = listBackups(where.local).find((f) => f.at <= Date.now() + HOUR);
  if (!newest || Date.now() - newest.at > maxAge) {
    try {
      backupNow(d, where);
    } catch (e) {
      console.error("backup failed:", msg(e));
    }
    return;
  }
  state.problems = { local: state.problems.local, extra: syncExtra(where) };
}

export function startBackups(d: DB) {
  if (state.timer) clearInterval(state.timer);
  check(d, 6 * HOUR);
  state.timer = setInterval(() => check(d, 3 * HOUR), 30 * 60_000);
  state.timer.unref();
}
