import { describe, it, expect, beforeEach } from "vitest";
import { openDb, type DB } from "./db";
import { seed } from "./seed";
import * as shop from "./shop";
import { getSettings, saveSettings } from "./settings";
import { groupLines, yangonDate, yangonTime } from "./lines";
import { receiptFor } from "./receipt";

let d: DB;
const waiter = 3;

beforeEach(() => {
  d = openDb(":memory:");
  seed(d);
});

const itemId = (name: string) => (d.prepare("select id from items where name = ?").get(name) as { id: number }).id;

describe("settings", () => {
  it("starts with the shop name and an 80mm roll", () => {
    const s = getSettings(d);
    expect(s.shopName).toBe("ရိုးရာ");
    expect(s.paperMm).toBe(80);
    expect(s.address).toBe("");
  });

  it("saves only what is sent and trims", () => {
    saveSettings(d, { phone: "  09 123 456  ", paperMm: 58 });
    const s = getSettings(d);
    expect(s.phone).toBe("09 123 456");
    expect(s.paperMm).toBe(58);
    expect(s.shopName).toBe("ရိုးရာ");
  });

  it("shows the cash notes until they're turned off", () => {
    expect(getSettings(d).cashNotes).toBe(true);
    saveSettings(d, { cashNotes: false });
    expect(getSettings(d).cashNotes).toBe(false);
    expect(() => saveSettings(d, { cashNotes: "no" })).toThrow();
  });

  it("lets the thank you line be emptied", () => {
    saveSettings(d, { thanks: "" });
    expect(getSettings(d).thanks).toBe("");
  });

  it("refuses bad values and saves nothing from that request", () => {
    expect(() => saveSettings(d, { phone: "1", paperMm: 70 })).toThrow("paper");
    expect(() => saveSettings(d, { phone: "1", address: "x".repeat(121) })).toThrow();
    expect(() => saveSettings(d, { shopName: "  " })).toThrow();
    expect(() => saveSettings(d, { nope: "x" })).toThrow();
    expect(() => saveSettings(d, { phone: 5 })).toThrow();
    expect(() => saveSettings(d, null)).toThrow();
    expect(getSettings(d).phone).toBe("");
  });
});

describe("lines and time", () => {
  it("shows Yangon time whatever the device says", () => {
    // 2026-12-16 18:00 UTC is 00:30 the next day in Yangon
    const t = Date.UTC(2026, 11, 16, 18, 0);
    expect(yangonTime(t)).toBe("00:30");
    expect(yangonDate(t)).toBe("17/12/2026");
  });

  it("joins the same order from two rounds and drops cancelled", () => {
    const tab = shop.openTable(d, 2, waiter);
    const tea = itemId("ရေနွေးကြမ်း");
    shop.sendRound(d, tab, waiter, [{ id: "a", itemId: tea, qty: 1, optionIds: [] }]);
    shop.sendRound(d, tab, waiter, [
      { id: "b", itemId: tea, qty: 2, optionIds: [] },
      { id: "c", itemId: tea, qty: 1, optionIds: [], parcel: true },
    ]);
    const lines = receiptFor(d, tab, { role: "waiter", canClose: false });
    if (!("receipt" in lines)) throw new Error("no receipt");
    const rows = groupLines(lines.receipt.lines);
    expect(rows.map((r) => [r.qty, r.parcel])).toEqual([
      [3, false],
      [1, true],
    ]);
  });
});

describe("receipt access", () => {
  it("serves an open bill to the floor and refuses the counters", () => {
    const tab = shop.openTable(d, 2, waiter);
    shop.sendRound(d, tab, waiter, [{ id: "a", itemId: itemId("ရေနွေးကြမ်း"), qty: 2, optionIds: [] }]);
    const r = receiptFor(d, tab, { role: "waiter", canClose: false });
    expect("receipt" in r && r.receipt.paid).toBeNull();
    expect("receipt" in r && r.receipt.total).toBeGreaterThan(0);
    expect(receiptFor(d, tab, { role: "food", canClose: false })).toEqual({ error: "not_allowed" });
    expect(receiptFor(d, tab, { role: "drink", canClose: false })).toEqual({ error: "not_allowed" });
  });

  it("gives a paid bill only to people who can close", () => {
    const tab = shop.openTable(d, 2, waiter);
    shop.sendRound(d, tab, waiter, [{ id: "a", itemId: itemId("ရေနွေးကြမ်း"), qty: 1, optionIds: [] }]);
    shop.markReady(d, "a");
    shop.markServed(d, "a", waiter);
    shop.closeTab(d, tab, { methodId: 1, expect: shop.billTotal(d, tab) }, waiter);
    expect(receiptFor(d, tab, { role: "waiter", canClose: false })).toEqual({ error: "not_allowed" });
    const r = receiptFor(d, tab, { role: "cashier", canClose: true });
    expect("receipt" in r && r.receipt.paid?.method).toBeTruthy();
  });

  it("says not found for ids that are not there", () => {
    expect(receiptFor(d, 9999, { role: "owner", canClose: true })).toEqual({ error: "not_found" });
  });
});
