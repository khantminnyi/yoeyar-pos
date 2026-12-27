import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { dayOf, DAY } from "./days";
import { openDb, type DB } from "./db";
import { reports, writeReports } from "./reports";
import { seed } from "./seed";
import * as shop from "./shop";
import * as stock from "./stock";

let d: DB;
const owner = 1;
const at = (day: number, h: number) => Date.UTC(2026, 11, day, h) - 6.5 * 3600_000;
// a thursday
const now = at(10, 12);

let n = 0;
function sale(name: string, qty: number, when: number) {
  const id = (d.prepare("select id from items where name = ?").get(name) as { id: number }).id;
  const tab = shop.openTable(d, 1, 3, when);
  shop.sendRound(d, tab, 3, [{ id: `k${++n}`, itemId: id, qty, optionIds: [] }], when);
  d.prepare("update lines set status = 'served' where tab_id = ?").run(tab);
  const total = shop.billTotal(d, tab);
  shop.closeTab(d, tab, { methodId: 1, expect: total }, 2, when);
  return total;
}

beforeEach(() => {
  d = openDb(":memory:");
  seed(d);
});

describe("stock", () => {
  it("adds what was bought, takes off what was used", () => {
    const id = stock.addItem(d, { name: "နို့ဆီ", unit: "ဘူး", low: 5, left: 3 }, owner, now);
    stock.buy(d, { id, qty: 10, cost: 30000 }, owner, now);
    stock.use(d, { id, qty: 0.1 }, owner, now);
    stock.use(d, { id, qty: 0.2 }, owner, now);
    expect(stock.stock(d)[0]).toMatchObject({ left: 12.7, short: false, price: 3000, before: null });
    stock.use(d, { id, qty: 8 }, owner, now);
    expect(stock.stock(d)[0]).toMatchObject({ left: 4.7, short: true });
    stock.count(d, { id, left: 6 }, owner, now);
    expect(stock.stock(d)[0]).toMatchObject({ left: 6, short: false });
  });

  it("puts something on the list when more was used than bought", () => {
    const id = stock.addItem(d, { name: "ဆီ", unit: "ပိဿာ" }, owner, now);
    stock.use(d, { id, qty: 1 }, owner, now);
    expect(stock.stock(d)[0]).toMatchObject({ left: -1, short: true });
  });

  it("knows the last two prices by the day they were for, and forgets a removed one", () => {
    const id = stock.addItem(d, { name: "ဆီ", unit: "ပိဿာ" }, owner, now);
    stock.buy(d, { id, qty: 2, cost: 24000 }, owner, now);
    stock.buy(d, { id, qty: 1, cost: 10000, day: "2026-12-08" }, owner, now);
    expect(stock.stock(d)[0]).toMatchObject({ price: 12000, before: 10000 });
    stock.remove(d, "stock_moves", stock.itemLog(d, id)[0].id, owner, now);
    expect(stock.stock(d)[0]).toMatchObject({ left: 1, price: 10000, before: null });
  });

  it("a recount stands, whatever gets written down late or removed from before it", () => {
    const id = stock.addItem(d, { name: "နို့ဆီ", unit: "ဘူး" }, owner, now);
    stock.buy(d, { id, qty: 100, cost: 3000 }, owner, now);
    const typo = stock.itemLog(d, id)[0].id;
    stock.count(d, { id, left: 12 }, owner, now);
    stock.buy(d, { id, qty: 10, cost: 3000, day: "2026-12-09" }, owner, now);
    stock.remove(d, "stock_moves", typo, owner, now);
    expect(stock.stock(d)[0]).toMatchObject({ left: 12, counted: "2026-12-10" });
    stock.use(d, { id, qty: 2 }, owner, now);
    expect(stock.stock(d)[0].left).toBe(10);
    expect(() => stock.editItem(d, { id, name: "နို့ဆီ", unit: "ဖာ" })).toThrow("unit already in use");
  });

  it("refuses nonsense", () => {
    const id = stock.addItem(d, { name: "ဆီ", unit: "ပိဿာ" }, owner, now);
    expect(() => stock.addItem(d, { name: "ဆီ", unit: "ဘူး" }, owner, now)).toThrow("already there");
    expect(() => stock.use(d, { id, qty: 0 }, owner, now)).toThrow();
    expect(() => stock.use(d, { id, qty: -1 }, owner, now)).toThrow();
    expect(() => stock.buy(d, { id, qty: 1, cost: 0 }, owner, now)).toThrow();
    expect(() => stock.buy(d, { id, qty: 1, cost: 100, day: "2026-12-11" }, owner, now)).toThrow("bad day");
    expect(() => stock.buy(d, { id, qty: 1, cost: 100, day: "2026-02-30" }, owner, now)).toThrow("bad day");
    stock.hideItem(d, id);
    expect(() => stock.use(d, { id, qty: 1 }, owner, now)).toThrow("no such item");
  });
});

describe("what's left after buying", () => {
  it("compares weeks, and a hidden item still cost what it cost", () => {
    const a = sale("ပလာတာ", 2, at(3, 9));
    const b = sale("ပလာတာ", 5, now);
    const id = stock.addItem(d, { name: "ဂျုံ", unit: "အိတ်" }, owner, now);
    stock.buy(d, { id, qty: 1, cost: 1000, day: "2026-12-02" }, owner, now);
    stock.buy(d, { id, qty: 1, cost: 1500 }, owner, now);
    stock.addCost(d, { name: "မီးဖိုး", amount: 700 }, owner, now);
    stock.hideItem(d, id);

    expect(stock.compare(d, "week", now).map((p) => [p.sold, p.bought, p.other, p.left])).toEqual([
      [b, 1500, 700, b - 2200],
      [a, 1000, 0, a - 1000],
    ]);
    expect(stock.compare(d, "month", now)).toHaveLength(1);
    const p = stock.period(d, "week", now);
    expect(p.dishes[0]).toMatchObject({ name: "ပလာတာ", qty: 5, before: 2 });
    expect(p.stock).toEqual([{ id, name: "ဂျုံ", unit: "အိတ်", bought: 1, cost: 1500, used: 0 }]);
  });

  it("a day in the middle of the night belongs to the evening before", () => {
    expect(dayOf("2026-12-10")).toBe(shop.dayStart(at(11, 2)));
    expect(stock.periodOf("day", at(11, 2)).to).toBe(dayOf("2026-12-10")! + DAY);
  });
});

describe("files for drive", () => {
  it("keeps a loss a number, or a sheet leaves it out of the sum", () => {
    stock.addCost(d, { name: "-လစာ", amount: 700 }, owner, now);
    const out = reports(d, now);
    expect(out["days.csv"]).toContain("2026-12-10,0,0,700,-700,0");
    expect(out["stock-2026-12.csv"]).toContain("'-လစာ");
  });

  it("writes them, and leaves one alone when nothing changed", () => {
    sale("ပလာတာ", 2, now);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yoeyar-"));
    try {
      writeReports(d, dir, now);
      expect(fs.readdirSync(dir).sort()).toEqual(["days.csv", "dishes-2026-12.csv", "months.csv", "weeks.csv"]);
      expect(fs.readFileSync(path.join(dir, "days.csv"), "utf8")).toBe(reports(d, now)["days.csv"]);
      const old = new Date(2020, 1, 1);
      fs.utimesSync(path.join(dir, "days.csv"), old, old);
      writeReports(d, dir, now);
      expect(fs.statSync(path.join(dir, "days.csv")).mtimeMs).toBe(old.getTime());
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
