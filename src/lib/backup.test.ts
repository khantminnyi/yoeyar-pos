import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { openDb, type DB } from "./db";
import { seed } from "./seed";
import { backupName, integrity, keepers, listBackups, makeBackup, NAME, nameTime, prune, syncExtra, type BackupFile } from "./backup";

let tmp: string;
let d: DB;
const script = path.resolve(__dirname, "../../scripts/restore.mjs");

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "yy-backup-"));
  d = openDb(path.join(tmp, "shop.db"));
  seed(d);
});

afterEach(() => {
  d.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const at = (y: number, mo: number, day: number, h = 12, mi = 0) => Date.UTC(y, mo - 1, day, h, mi) - 6.5 * 3600_000;
const file = (t: number): BackupFile => ({ name: backupName(t), size: 1, at: t });

describe("names", () => {
  it("uses yangon time", () => {
    expect(backupName(Date.UTC(2026, 11, 16, 18, 0))).toBe("shop-2026-12-17-0030.db");
    expect(nameTime("shop-2026-12-17-0030.db")).toBe(Date.UTC(2026, 11, 16, 18, 0));
  });

  it("accepts only the exact pattern", () => {
    expect(NAME.test("shop-2026-12-17-0030.db")).toBe(true);
    for (const bad of ["../shop-2026-12-17-0030.db", "shop-2026-12-17-0030.db.part", "shop-2026-12-17-0030.db/", "a/shop-2026-12-17-0030.db",
      "shop-2026-12-17-0030.dbx", "shop.db", "shop-2026-12-17-0030.db\n..", "shop-2026-12-17-00300.db", "shop-before-restore-2026-12-17-0030.db"]) {
      expect(NAME.test(bad), bad).toBe(false);
    }
  });
});

describe("rotation", () => {
  it("keeps the newest 12 whatever their age", () => {
    const now = at(2026, 12, 16);
    const files = Array.from({ length: 12 }, (_, i) => file(now - i * 60_000));
    expect(keepers(files, now).size).toBe(12);
  });

  it("keeps one per day for 30 days, newest of the day", () => {
    const now = at(2026, 12, 16);
    const recent = Array.from({ length: 12 }, (_, i) => file(now - i * 60_000));
    const old = file(at(2026, 11, 20, 9));
    const olderSameDay = file(at(2026, 11, 20, 8));
    const tooOld = file(at(2026, 11, 10, 9));
    const k = keepers([...recent, old, olderSameDay, tooOld].sort((a, b) => b.at - a.at), now);
    expect(k.has(old.name)).toBe(true);
    expect(k.has(olderSameDay.name)).toBe(false);
    // outside the daily window, and the 20th is the newest of that month
    expect(k.has(tooOld.name)).toBe(false);
  });

  it("keeps the newest of each past month", () => {
    const now = at(2026, 12, 16);
    const jan = [file(at(2026, 1, 20)), file(at(2026, 1, 5))];
    const dec2025 = file(at(2025, 12, 28));
    const nov2025 = file(at(2025, 11, 28));
    const feb = file(at(2026, 2, 3));
    const all = [...Array.from({ length: 12 }, (_, i) => file(now - i * 3600_000)), ...jan, feb, dec2025, nov2025].sort((a, b) => b.at - a.at);
    const k = keepers(all, now);
    expect(k.has(jan[0].name)).toBe(true);
    expect(k.has(jan[1].name)).toBe(false);
    expect(k.has(feb.name)).toBe(true);
    expect(k.has(dec2025.name)).toBe(false);
    expect(k.has(nov2025.name)).toBe(false);
  });

  it("only deletes files that match the name", () => {
    const dir = path.join(tmp, "b");
    fs.mkdirSync(dir);
    const now = at(2026, 12, 16);
    for (let i = 0; i < 20; i++) fs.writeFileSync(path.join(dir, backupName(now - i * 60_000)), "x");
    const strangers = ["notes.txt", "shop-2026-12-16-0930.db.part", "shop-before-restore-2026-12-16-0930.db", "shop.db", "shop-x.db"];
    for (const s of strangers) fs.writeFileSync(path.join(dir, s), "x");
    prune(dir, now);
    expect(listBackups(dir).length).toBeGreaterThanOrEqual(12);
    for (const s of strangers) expect(fs.existsSync(path.join(dir, s)), s).toBe(true);
  });
});

describe("making a backup", () => {
  it("writes a checked copy with the right name and no leftovers", () => {
    const local = path.join(tmp, "backups");
    const now = at(2026, 12, 16, 9, 30);
    const r = makeBackup(d, { local }, now);
    expect(r.name).toBe("shop-2026-12-16-0930.db");
    expect(fs.readdirSync(local)).toEqual([r.name]);
    expect(integrity(path.join(local, r.name))).toBe(true);
    const copy = new DatabaseSync(path.join(local, r.name), { readOnly: true });
    expect(copy.prepare("select count(*) as n from staff").get()).toEqual(d.prepare("select count(*) as n from staff").get());
    copy.close();
  });

  it("still succeeds locally when the second folder is missing", () => {
    const local = path.join(tmp, "backups");
    const extra = path.join(tmp, "no-usb");
    const r = makeBackup(d, { local, extra }, at(2026, 12, 16));
    expect(r.problems).toEqual({ local: null, extra: "missing" });
    expect(listBackups(local)).toHaveLength(1);
    expect(fs.existsSync(extra)).toBe(false);
  });

  it("copies to the second folder when it is there, and catches up later", () => {
    const local = path.join(tmp, "backups");
    const extra = path.join(tmp, "usb");
    const r = makeBackup(d, { local, extra }, at(2026, 12, 16));
    expect(r.problems.extra).toBe("missing");
    fs.mkdirSync(extra);
    expect(syncExtra({ local, extra })).toBeNull();
    expect(fs.readdirSync(extra)).toEqual([r.name]);
  });

  it("reports a second folder that is a plain file", () => {
    const extra = path.join(tmp, "usb");
    fs.writeFileSync(extra, "x");
    expect(makeBackup(d, { local: path.join(tmp, "b"), extra }).problems.extra).toBe("not_a_folder");
  });
});

function run(...args: string[]) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  return { code: r.status, out: r.stdout };
}

describe("restore", () => {
  it("brings back a backup and keeps the old file with its unsaved wal content", () => {
    const local = path.join(tmp, "backups");
    const { name } = makeBackup(d, { local }, at(2026, 12, 16));
    d.exec("insert into settings (key, value) values ('after_backup', '1')");
    // copying a live db with its wal is what a crash leaves behind: content that only the wal has
    const crashed = path.join(tmp, "crashed");
    fs.mkdirSync(crashed);
    for (const s of ["", "-wal"]) fs.copyFileSync(path.join(tmp, `shop.db${s}`), path.join(crashed, `shop.db${s}`));
    expect(fs.statSync(path.join(crashed, "shop.db-wal")).size).toBeGreaterThan(0);

    const r = run(path.join(local, name), path.join(crashed, "shop.db"));
    expect(r.code, r.out).toBe(0);

    const target = new DatabaseSync(path.join(crashed, "shop.db"));
    expect(target.prepare("select count(*) as n from settings where key = 'after_backup'").get()).toEqual({ n: 0 });
    target.close();
    expect(fs.existsSync(path.join(crashed, "shop.db-wal"))).toBe(false);

    const kept = fs.readdirSync(crashed).filter((f) => f.startsWith("shop-before-restore-"));
    expect(kept).toHaveLength(1);
    const old = new DatabaseSync(path.join(crashed, kept[0]));
    expect(old.prepare("select count(*) as n from settings where key = 'after_backup'").get()).toEqual({ n: 1 });
    old.close();
  });

  it("refuses while the database is open somewhere else", () => {
    const local = path.join(tmp, "backups");
    const { name } = makeBackup(d, { local }, at(2026, 12, 16));
    const r = run(path.join(local, name), path.join(tmp, "shop.db"));
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/Nothing was changed/);
    expect(fs.readdirSync(tmp).some((f) => f.startsWith("shop-before-restore-"))).toBe(false);
  });

  it("refuses a file that is damaged or not a shop database", () => {
    const junk = path.join(tmp, "junk.db");
    fs.writeFileSync(junk, "this is not sqlite at all, not even close, nope".repeat(50));
    expect(run(junk, path.join(tmp, "x.db")).code).toBe(1);
    const other = new DatabaseSync(path.join(tmp, "other.db"));
    other.exec("create table a (b)");
    other.close();
    const r = run(path.join(tmp, "other.db"), path.join(tmp, "x.db"));
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/shop database/);
  });
});
