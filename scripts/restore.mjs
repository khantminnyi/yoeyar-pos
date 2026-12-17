// put a backup back as the shop database. stop the app first.
//   node scripts/restore.mjs data/backups/shop-2026-12-16-0930.db [data/shop.db]
// the current database is kept next to it as shop-before-restore-<time>.db, nothing is deleted

import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const [backup, target = path.join("data", "shop.db")] = process.argv.slice(2);
if (!backup) {
  console.log("usage: node scripts/restore.mjs <backup file> [data/shop.db]");
  process.exit(1);
}

const stop = (why) => {
  console.log(`Nothing was changed. ${why}`);
  process.exit(1);
};

function problem(file) {
  let d;
  try {
    d = new DatabaseSync(file, { readOnly: true });
    const rows = d.prepare("pragma integrity_check").all();
    if (rows.length !== 1 || rows[0].integrity_check !== "ok") return "The database is damaged.";
    const tables = new Set(d.prepare("select name from sqlite_master where type = 'table'").all().map((r) => r.name));
    if (!["staff", "items", "tabs", "settings"].every((t) => tables.has(t))) return "It doesn't look like a shop database.";
    return null;
  } catch (e) {
    return `It can't be opened (${e.message}).`;
  } finally {
    d?.close();
  }
}

if (!fs.existsSync(backup)) stop(`${backup} doesn't exist.`);
const bad = problem(backup);
if (bad) stop(`${backup}: ${bad}`);

// the running app keeps shop.db open in wal mode. asking for an exclusive lock fails with "locked"
// while any other program has it open, and that is the only sign we trust
function inUse(file) {
  let d;
  try {
    d = new DatabaseSync(file);
    d.exec("pragma busy_timeout = 0; pragma locking_mode = exclusive; select count(*) from sqlite_master");
    return false;
  } catch (e) {
    return /locked|busy/i.test(e.message);
  } finally {
    d?.close();
  }
}

const had = fs.existsSync(target);
if (had && inUse(target)) stop(`${target} is open in another program, most likely the shop app. Stop the app and run this again.`);

const sides = ["", "-wal", "-shm"];
let kept = null;
if (had) {
  // fold unsaved wal content into the main file first, so the kept copy is whole on its own
  let folded = true;
  try {
    const d = new DatabaseSync(target);
    d.exec("pragma wal_checkpoint(truncate)");
    d.close();
  } catch {
    folded = false;
  }
  const t = new Date(Date.now() + 6.5 * 3600_000).toISOString();
  const stamp = `${t.slice(0, 10)}-${t.slice(11, 13)}${t.slice(14, 16)}`;
  const base = path.join(path.dirname(target), `shop-before-restore-${stamp}.db`);
  if (fs.existsSync(base)) stop(`${base} already exists. Wait a minute and run this again.`);
  for (const s of sides) if (fs.existsSync(target + s)) fs.renameSync(target + s, base + s);
  kept = base;
  if (!folded) console.log("The old database couldn't be tidied up, so its -wal and -shm files were kept with it.");
}

// the leftover side files belong to the old database and would corrupt the new one
for (const s of sides.slice(1)) fs.rmSync(target + s, { force: true });
fs.mkdirSync(path.dirname(target), { recursive: true });
const part = `${target}.part`;
fs.copyFileSync(backup, part);
fs.renameSync(part, target);

const after = problem(target);
if (after) {
  console.log(`The restored file failed its check afterwards: ${after}`);
  if (kept) console.log(`Your old database is still at ${kept}.`);
  process.exit(1);
}

console.log(`Restored ${target} from ${backup}.`);
console.log(kept ? `The database that was there is kept at ${kept}.` : "There was no database there before.");
console.log("Start the app again.");
