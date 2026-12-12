import { describe, it, expect, beforeEach } from "vitest";
import { openDb, type DB } from "./db";
import { seed } from "./seed";
import * as shop from "./shop";

let d: DB;
const waiter = 3;

function itemId(name: string) {
  return (d.prepare("select id from items where name = ?").get(name) as { id: number }).id;
}
function optionId(item: string, name: string) {
  return (
    d
      .prepare("select o.id from options o join option_groups g on g.id = o.group_id join items i on i.id = g.item_id where i.name = ? and o.name = ?")
      .get(item, name) as { id: number }
  ).id;
}
function lineStatus(id: string) {
  return (d.prepare("select status from lines where id = ?").get(id) as { status: string }).status;
}

beforeEach(() => {
  d = openDb(":memory:");
  seed(d);
});

describe("sending orders", () => {
  it("stores a round once even if the tablet sends it twice", () => {
    const tab = shop.openTable(d, 7, waiter);
    const lines = [{ id: "a1", itemId: itemId("လက်ဖက်ရည်"), qty: 2, optionIds: [optionId("လက်ဖက်ရည်", "ပေါ့ဆိမ့်")] }];
    expect(shop.sendRound(d, tab, waiter, lines).round).toBe(1);
    expect(shop.sendRound(d, tab, waiter, lines).added).toBe(0);
    expect((d.prepare("select count(*) c from lines").get() as { c: number }).c).toBe(1);
  });

  it("snapshots price with options and routes to the right counter", () => {
    const tab = shop.openTable(d, 1, waiter);
    shop.sendRound(d, tab, waiter, [
      { id: "t", itemId: itemId("လက်ဖက်ရည်"), qty: 1, optionIds: [optionId("လက်ဖက်ရည်", "အေး")] },
      { id: "m", itemId: itemId("မုန့်ဟင်းခါး"), qty: 1, optionIds: [optionId("မုန့်ဟင်းခါး", "အီကြာကွေးနဲ့")], note: " အစပ်မပါ " },
    ]);
    const t = d.prepare("select * from lines where id = 't'").get() as Record<string, unknown>;
    const m = d.prepare("select * from lines where id = 'm'").get() as Record<string, unknown>;
    expect(t.station).toBe("drink");
    expect(t.unit_price).toBe(1100);
    expect(m.station).toBe("food");
    expect(m.unit_price).toBe(1800);
    expect(m.note).toBe("အစပ်မပါ");
  });

  it("refuses sold out items and says which", () => {
    const tab = shop.openTable(d, 1, waiter);
    shop.setSoldOut(d, itemId("ပလာတာ"), true);
    expect(() => shop.sendRound(d, tab, waiter, [{ id: "x", itemId: itemId("ပလာတာ"), qty: 1, optionIds: [] }])).toThrow("sold out");
    expect((d.prepare("select count(*) c from lines").get() as { c: number }).c).toBe(0);
  });

  it("numbers rounds per table", () => {
    const tab = shop.openTable(d, 2, waiter);
    shop.sendRound(d, tab, waiter, [{ id: "r1", itemId: itemId("နံပြား"), qty: 1, optionIds: [] }]);
    expect(shop.sendRound(d, tab, waiter, [{ id: "r2", itemId: itemId("နံပြား"), qty: 1, optionIds: [] }]).round).toBe(2);
  });
});

describe("cancelling after send", () => {
  it("only comes off once the kitchen accepts", () => {
    const tab = shop.openTable(d, 3, waiter);
    shop.sendRound(d, tab, waiter, [{ id: "p", itemId: itemId("ပလာတာ"), qty: 3, optionIds: [] }]);
    const c = shop.askCancel(d, "p", 1, waiter);
    expect(shop.liveQty(d, "p")).toBe(3);
    shop.decideCancel(d, c, true, 5);
    expect(shop.liveQty(d, "p")).toBe(2);
    expect(lineStatus("p")).toBe("queued");
  });

  it("cancels the whole line when everything is accepted", () => {
    const tab = shop.openTable(d, 3, waiter);
    shop.sendRound(d, tab, waiter, [{ id: "p", itemId: itemId("ပလာတာ"), qty: 1, optionIds: [] }]);
    shop.decideCancel(d, shop.askCancel(d, "p", 1, waiter), true, 5);
    expect(lineStatus("p")).toBe("cancelled");
  });

  it("keeps it when the kitchen says already made", () => {
    const tab = shop.openTable(d, 3, waiter);
    shop.sendRound(d, tab, waiter, [{ id: "p", itemId: itemId("ပလာတာ"), qty: 1, optionIds: [] }]);
    shop.decideCancel(d, shop.askCancel(d, "p", 1, waiter), false, 5);
    expect(shop.liveQty(d, "p")).toBe(1);
    expect(lineStatus("p")).toBe("queued");
  });

  it("won't serve while a cancel is waiting, and won't cancel once served", () => {
    const tab = shop.openTable(d, 3, waiter);
    shop.sendRound(d, tab, waiter, [{ id: "p", itemId: itemId("ပလာတာ"), qty: 1, optionIds: [] }]);
    shop.markReady(d, "p");
    const c = shop.askCancel(d, "p", 1, waiter);
    expect(() => shop.markServed(d, "p", waiter)).toThrow("cancel waiting");
    shop.decideCancel(d, c, false, 5);
    shop.markServed(d, "p", waiter);
    expect(lineStatus("p")).toBe("served");
  });

  it("won't ask to cancel more than is left", () => {
    const tab = shop.openTable(d, 3, waiter);
    shop.sendRound(d, tab, waiter, [{ id: "p", itemId: itemId("ပလာတာ"), qty: 2, optionIds: [] }]);
    shop.askCancel(d, "p", 2, waiter);
    expect(() => shop.askCancel(d, "p", 1, waiter)).toThrow();
  });
});

describe("tables", () => {
  it("ready, served, then the table can close", () => {
    const tab = shop.openTable(d, 4, waiter);
    shop.sendRound(d, tab, waiter, [{ id: "n", itemId: itemId("နံပြား"), qty: 1, optionIds: [] }]);
    expect(() => shop.closeTab(d, tab)).toThrow();
    shop.markReady(d, "n");
    shop.markServed(d, "n", 4);
    shop.closeTab(d, tab);
    expect(shop.openTabFor(d, 4)).toBeNull();
  });

  it("won't move onto a busy table", () => {
    const a = shop.openTable(d, 5, waiter);
    shop.openTable(d, 6, waiter);
    expect(() => shop.moveTab(d, a, 6)).toThrow("taken");
    shop.moveTab(d, a, 8);
    expect(shop.openTabFor(d, 8)).toBe(a);
  });

  it("merging moves lines and keeps round order", () => {
    const a = shop.openTable(d, 9, waiter);
    const b = shop.openTable(d, 10, waiter);
    shop.sendRound(d, a, waiter, [{ id: "a", itemId: itemId("နံပြား"), qty: 1, optionIds: [] }]);
    shop.sendRound(d, b, waiter, [{ id: "b", itemId: itemId("နံပြား"), qty: 1, optionIds: [] }]);
    shop.mergeTab(d, a, b);
    const rows = d.prepare("select id, round from lines where tab_id = ? order by round").all(b) as { id: string; round: number }[];
    expect(rows.map((r) => r.id)).toEqual(["b", "a"]);
    expect(shop.openTabFor(d, 9)).toBeNull();
  });

  it("merging keeps the note and clears a takeaway tile", () => {
    const ta = shop.newTakeaway(d, waiter);
    shop.setTabNote(d, ta.tabId, "ကလေးပါတယ်");
    const b = shop.openTable(d, 11, waiter);
    shop.mergeTab(d, ta.tabId, b);
    expect((d.prepare("select note from tabs where id = ?").get(b) as { note: string }).note).toBe("ကလေးပါတယ်");
    expect((d.prepare("select active from tables where id = ?").get(ta.tableId) as { active: number }).active).toBe(0);
  });

  it("takeaways count up per shop day", () => {
    const t0 = Date.UTC(2026, 11, 12, 3, 0); // 9:30am Yangon
    expect(shop.newTakeaway(d, waiter, t0).label).toBe("1");
    expect(shop.newTakeaway(d, waiter, t0 + 60_000).label).toBe("2");
    expect(shop.newTakeaway(d, waiter, t0 + 24 * 3600_000).label).toBe("1");
  });
});
