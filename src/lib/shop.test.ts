import { describe, it, expect, beforeEach } from "vitest";
import { openDb, type DB } from "./db";
import { seed } from "./seed";
import * as shop from "./shop";
import { paidBill, paidSince } from "./views";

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
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof shop.ShopError) return e.code;
    throw e;
  }
  return "none";
};
// answers every pick-one group the way the picker does: the named option if there is one, else the default or first
function picks(item: string, ...names: string[]) {
  const groups = d
    .prepare("select g.id from option_groups g join items i on i.id = g.item_id where i.name = ? and g.multi = 0 order by g.sort, g.id")
    .all(item) as { id: number }[];
  return groups.map((g) => {
    const opts = d.prepare("select id, name, is_default from options where group_id = ? order by sort, id").all(g.id) as { id: number; name: string; is_default: number }[];
    return (opts.find((o) => names.includes(o.name)) ?? opts.find((o) => o.is_default) ?? opts[0]).id;
  });
}
// close in cash for whatever the bill says
function pay(tab: number, now?: number) {
  return shop.closeTab(d, tab, { methodId: 1, expect: shop.billTotal(d, tab) }, waiter, now);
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
    const lines = [{ id: "a1", itemId: itemId("လက်ဖက်ရည်"), qty: 2, optionIds: picks("လက်ဖက်ရည်", "ပေါ့ဆိမ့်") }];
    expect(shop.sendRound(d, tab, waiter, lines).round).toBe(1);
    expect(shop.sendRound(d, tab, waiter, lines).added).toBe(0);
    expect((d.prepare("select count(*) c from lines").get() as { c: number }).c).toBe(1);
  });

  it("snapshots price with options and routes to the right counter", () => {
    const tab = shop.openTable(d, 1, waiter);
    shop.sendRound(d, tab, waiter, [
      { id: "t", itemId: itemId("လက်ဖက်ရည်"), qty: 1, optionIds: picks("လက်ဖက်ရည်", "အေး") },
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
    expect(() => pay(tab)).toThrow();
    shop.markReady(d, "n");
    shop.markServed(d, "n", 4);
    pay(tab);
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
    expect(shop.openTabFor(d, 9)).toBe(b);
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
    const a = shop.newTakeaway(d, waiter, t0);
    const b = shop.newTakeaway(d, waiter, t0 + 60_000);
    expect([a.label, b.label]).toEqual(["1", "2"]);
    for (const x of [a, b]) shop.closeTab(d, x.tabId, { methodId: null, expect: 0 }, waiter, t0 + 120_000);
    expect(shop.newTakeaway(d, waiter, t0 + 24 * 3600_000).label).toBe("1");
  });
});

describe("parcel, splits and sold out choices", () => {
  it("charges the parcel extra only on parcel lines", () => {
    const tab = shop.openTable(d, 4, waiter);
    const tea = itemId("လက်ဖက်ရည်");
    shop.sendRound(d, tab, waiter, [
      { id: "in", itemId: tea, qty: 1, optionIds: picks("လက်ဖက်ရည်") },
      { id: "out", itemId: tea, qty: 1, optionIds: picks("လက်ဖက်ရည်"), parcel: true },
    ]);
    const price = (id: string) => (d.prepare("select unit_price p, parcel from lines where id = ?").get(id) as { p: number; parcel: number });
    expect(price("in")).toEqual({ p: 800, parcel: 0 });
    expect(price("out")).toEqual({ p: 1000, parcel: 1 });
  });

  it("refuses a sold out choice but not the rest of the item", () => {
    const tab = shop.openTable(d, 4, waiter);
    const noodle = itemId("ရှမ်းခေါက်ဆွဲ");
    shop.setOptionSoldOut(d, optionId("ရှမ်းခေါက်ဆွဲ", "ဂျုံခေါက်ဆွဲ"), true);
    expect(() =>
      shop.sendRound(d, tab, waiter, [{ id: "w", itemId: noodle, qty: 1, optionIds: [optionId("ရှမ်းခေါက်ဆွဲ", "ဂျုံခေါက်ဆွဲ")] }]),
    ).toThrow("sold out");
    shop.sendRound(d, tab, waiter, [{ id: "r", itemId: noodle, qty: 1, optionIds: [optionId("ရှမ်းခေါက်ဆွဲ", "ဆန်ခေါက်ဆွဲ")] }]);
    expect(lineStatus("r")).toBe("queued");
  });

  it("splits a table in two at most, and each half keeps its letter", () => {
    const part = (id: number) => (d.prepare("select part from tabs where id = ?").get(id) as { part: string | null }).part;
    const a = shop.openTable(d, 9, waiter);
    const b = shop.splitTab(d, a, waiter);
    expect([part(a), part(b)]).toEqual(["A", "B"]);
    expect(code(() => shop.splitTab(d, a, waiter))).toBe("too_many");
    pay(a);
    // the group left at the table keeps its letter, the next one gets the free one
    expect(part(b)).toBe("B");
    const c = shop.splitTab(d, b, waiter);
    expect(part(c)).toBe("A");
    expect(code(() => shop.reopenTab(d, a, waiter))).toBe("table_taken");
  });

  it("an empty table joined to another shares its order until it's paid", () => {
    const a = shop.openTable(d, 9, waiter);
    shop.joinTable(d, a, 10);
    expect(shop.openTable(d, 10, waiter)).toBe(a);
    const b = shop.openTable(d, 11, waiter);
    expect(code(() => shop.moveTab(d, b, 10))).toBe("table_busy");
    expect(code(() => shop.joinTable(d, b, 10))).toBe("table_busy");
    // both tables come along when that one joins a third
    shop.mergeTab(d, a, b);
    expect([9, 10].map((t) => shop.openTabFor(d, t))).toEqual([b, b]);
    shop.unjoinTable(d, b, 9);
    expect(shop.openTabFor(d, 9)).toBeNull();
    pay(b);
    expect([9, 10, 11].map((t) => shop.openTabFor(d, t))).toEqual([null, null, null]);
  });

  it("a bill paid by mistake comes back with its joined table, unless someone sat down there", () => {
    const a = shop.openTable(d, 9, waiter);
    shop.joinTable(d, a, 10);
    shop.joinTable(d, a, 10);
    shop.sendRound(d, a, waiter, [{ id: "a", itemId: itemId("နံပြား"), qty: 1, optionIds: [] }]);
    shop.markReady(d, "a");
    shop.markServed(d, "a", waiter);
    pay(a);
    shop.reopenTab(d, a, waiter);
    expect(shop.openTabFor(d, 10)).toBe(a);
    pay(a);
    const b = shop.openTable(d, 10, waiter);
    shop.reopenTab(d, a, waiter);
    expect(shop.openTabFor(d, 10)).toBe(b);
    expect(d.prepare("select * from joined").all()).toEqual([]);
  });

  it("moving, or going into a parcel, frees the joined table", () => {
    const a = shop.openTable(d, 9, waiter);
    shop.joinTable(d, a, 10);
    shop.moveTab(d, a, 11);
    expect(shop.openTabFor(d, 10)).toBeNull();
    shop.joinTable(d, a, 10);
    shop.mergeTab(d, a, shop.newTakeaway(d, waiter).tabId);
    expect([10, 11].map((t) => shop.openTabFor(d, t))).toEqual([null, null]);
  });

  it("merging two halves of a table leaves nothing joined", () => {
    const a = shop.openTable(d, 9, waiter);
    const b = shop.splitTab(d, a, waiter);
    shop.mergeTab(d, b, a);
    expect(d.prepare("select * from joined").all()).toEqual([]);
  });

  it("a part moved to its own table drops its letter", () => {
    const a = shop.openTable(d, 9, waiter);
    const b = shop.splitTab(d, a, waiter);
    shop.moveTab(d, b, 11);
    const row = d.prepare("select table_id t, part from tabs where id = ?").get(b) as { t: number; part: string | null };
    expect(row).toEqual({ t: 11, part: null });
    expect(() => shop.splitTab(d, a, waiter)).not.toThrow();
  });

  it("won't split a takeaway or close a table twice", () => {
    const ta = shop.newTakeaway(d, waiter);
    expect(() => shop.splitTab(d, ta.tabId, waiter)).toThrow("takeaway");
    const t = shop.openTable(d, 10, waiter);
    pay(t);
    expect(() => pay(t)).toThrow("not open");
  });

  it("adds new columns to an old database", async () => {
    const { DatabaseSync } = await import("node:sqlite");
    const { openDb } = await import("./db");
    const os = await import("node:os");
    const path = await import("node:path");
    const file = path.join(os.tmpdir(), `yy-old-${Date.now()}.db`);
    const old = new DatabaseSync(file);
    old.exec("create table items (id integer primary key, category_id integer, name text, price integer)");
    old.close();
    const fresh = openDb(file);
    const cols = (fresh.prepare("pragma table_info(items)").all() as { name: string }[]).map((c) => c.name);
    expect(cols).toContain("parcel_extra");
    fresh.close();
  });
});

describe("counter", () => {
  it("marks a pile ready at once and skips what already moved on", () => {
    const a = shop.openTable(d, 5, waiter);
    const b = shop.openTable(d, 6, waiter);
    const pala = itemId("ပလာတာ");
    shop.sendRound(d, a, waiter, [{ id: "x", itemId: pala, qty: 2, optionIds: [] }]);
    shop.sendRound(d, b, waiter, [
      { id: "y", itemId: pala, qty: 1, optionIds: [] },
      { id: "z", itemId: pala, qty: 1, optionIds: [] },
    ]);
    shop.markReady(d, "y");
    shop.decideCancel(d, shop.askCancel(d, "z", 1, waiter), true, 5);
    expect(shop.markReadyMany(d, ["x", "y", "z", "x"])).toEqual(["x"]);
    expect([lineStatus("x"), lineStatus("y"), lineStatus("z")]).toEqual(["ready", "ready", "cancelled"]);
  });

  const qtyOf = (id: string) => (d.prepare("select qty from lines where id = ?").get(id) as { qty: number } | undefined)?.qty;

  it("takes one at a time off a line of three", () => {
    const t = shop.openTable(d, 5, waiter);
    shop.sendRound(d, t, waiter, [{ id: "p", itemId: itemId("ပလာတာ"), qty: 3, optionIds: [] }]);
    const first = shop.markReadyOne(d, "p", 5);
    expect(first).not.toBe("p");
    expect([qtyOf("p"), lineStatus("p"), qtyOf(first), lineStatus(first)]).toEqual([2, "queued", 1, "ready"]);
    const second = shop.markReadyOne(d, "p", 5);
    expect(second).not.toBe(first);
    // the last one is the line itself
    expect(shop.markReadyOne(d, "p", 5)).toBe("p");
    expect([qtyOf("p"), lineStatus("p")]).toEqual([1, "ready"]);
    expect(shop.billTotal(d, t)).toBe(3 * (d.prepare("select price from items where name = 'ပလာတာ'").get() as { price: number }).price);
    expect(code(() => shop.markReadyOne(d, "p", 5))).toBe("bad_state");
  });

  it("puts an undone one back on its line", () => {
    const t = shop.openTable(d, 5, waiter);
    shop.sendRound(d, t, waiter, [{ id: "p", itemId: itemId("ပလာတာ"), qty: 2, optionIds: [] }]);
    const one = shop.markReadyOne(d, "p", 5);
    expect(shop.undoReady(d, one)).toBe("p");
    expect([qtyOf("p"), lineStatus("p"), qtyOf(one)]).toEqual([2, "queued", undefined]);
  });

  it("keeps an undone one apart once the rest is ready too", () => {
    const t = shop.openTable(d, 5, waiter);
    shop.sendRound(d, t, waiter, [{ id: "p", itemId: itemId("ပလာတာ"), qty: 2, optionIds: [] }]);
    const one = shop.markReadyOne(d, "p", 5);
    shop.markReadyOne(d, "p", 5);
    expect(shop.undoReady(d, one)).toBe(one);
    expect([lineStatus(one), lineStatus("p")]).toEqual(["queued", "ready"]);
  });

  it("leaves what a cancel asks for on the counter", () => {
    const t = shop.openTable(d, 5, waiter);
    shop.sendRound(d, t, waiter, [{ id: "p", itemId: itemId("ပလာတာ"), qty: 2, optionIds: [] }]);
    shop.askCancel(d, "p", 1, waiter);
    // one to make and one they may not want: the tap marks the line, the cancel still waits on it
    expect(shop.markReadyOne(d, "p", 5)).toBe("p");
    expect(qtyOf("p")).toBe(2);
  });
});

describe("paying", () => {
  function served(tab: number, id: string, item: string, qty = 1, parcel = false) {
    shop.sendRound(d, tab, waiter, [{ id, itemId: itemId(item), qty, optionIds: [], parcel }]);
    shop.markReady(d, id);
    shop.markServed(d, id, waiter);
  }
  const tabRow = (id: number) =>
    d.prepare("select status, total, pay_method, closed_by from tabs where id = ?").get(id) as Record<string, unknown>;
  const price = (name: string) => (d.prepare("select price from items where name = ?").get(name) as { price: number }).price;

  it("keeps the total and how it was paid", () => {
    const t = shop.openTable(d, 5, waiter);
    served(t, "a", "ပလာတာ", 2);
    const kbz = (d.prepare("select id from pay_methods where name = 'KBZPay'").get() as { id: number }).id;
    shop.closeTab(d, t, { methodId: kbz, expect: price("ပလာတာ") * 2 }, 6);
    expect(tabRow(t)).toEqual({ status: "closed", total: price("ပလာတာ") * 2, pay_method: "KBZPay", closed_by: 6 });
  });

  it("leaves cancelled stuff off the bill", () => {
    const t = shop.openTable(d, 5, waiter);
    shop.sendRound(d, t, waiter, [{ id: "a", itemId: itemId("ပလာတာ"), qty: 3, optionIds: [] }]);
    shop.decideCancel(d, shop.askCancel(d, "a", 1, waiter), true, 5);
    expect(shop.billTotal(d, t)).toBe(price("ပလာတာ") * 2);
  });

  it("stops the cashier if the bill moved under them", () => {
    const t = shop.openTable(d, 5, waiter);
    served(t, "a", "ပလာတာ");
    expect(() => shop.closeTab(d, t, { methodId: 1, expect: 100 }, waiter)).toThrow("bill changed");
    expect(tabRow(t).status).toBe("open");
  });

  it("won't take a hidden way to pay", () => {
    const t = shop.openTable(d, 5, waiter);
    served(t, "a", "ပလာတာ");
    d.exec("update pay_methods set active = 0 where id = 2");
    expect(() => shop.closeTab(d, t, { methodId: 2, expect: shop.billTotal(d, t) }, waiter)).toThrow("no such way");
  });

  it("can reopen a table closed by mistake, unless it's taken again", () => {
    const t = shop.openTable(d, 5, waiter);
    served(t, "a", "ပလာတာ");
    pay(t);
    shop.reopenTab(d, t, 5);
    expect(tabRow(t)).toEqual({ status: "open", total: null, pay_method: null, closed_by: null });
    pay(t);
    shop.openTable(d, 5, waiter);
    expect(() => shop.reopenTab(d, t, 5)).toThrow("in use");
  });

  it("brings a reopened takeaway back on the board", () => {
    const ta = shop.newTakeaway(d, waiter);
    served(ta.tabId, "a", "ပလာတာ", 1, true);
    pay(ta.tabId);
    shop.reopenTab(d, ta.tabId, 5);
    expect((d.prepare("select active from tables where id = ?").get(ta.tableId) as { active: number }).active).toBe(1);
  });

  it("can fix the way it was paid afterwards", () => {
    const t = shop.openTable(d, 5, waiter);
    served(t, "a", "ပလာတာ");
    pay(t);
    shop.changePayMethod(d, t, 3, 5);
    expect(tabRow(t).pay_method).toBe("AYA Pay");
  });
});

describe("closing an empty table", () => {
  it("needs no way to pay when nothing is owed, but does once something is", () => {
    const t = shop.openTable(d, 6, waiter);
    shop.closeTab(d, t, { methodId: null, expect: 0 }, waiter);
    const t2 = shop.openTable(d, 6, waiter);
    shop.sendRound(d, t2, waiter, [{ id: "z", itemId: itemId("ပလာတာ"), qty: 1, optionIds: [] }]);
    shop.markReady(d, "z");
    shop.markServed(d, "z", waiter);
    expect(() => shop.closeTab(d, t2, { methodId: null, expect: shop.billTotal(d, t2) }, waiter)).toThrow("no such way");
  });
});

describe("fixing paid bills", () => {
  it("won't bring back a table that was merged away", () => {
    const a = shop.openTable(d, 7, waiter);
    const b = shop.openTable(d, 8, waiter);
    shop.mergeTab(d, a, b);
    expect(() => shop.reopenTab(d, a, 5)).toThrow("not closed");
  });

  it("only changes today's bills", () => {
    const t = shop.openTable(d, 7, waiter);
    pay(t, Date.now() - 2 * 86400_000);
    expect(() => shop.changePayMethod(d, t, 2, 5)).toThrow("before today");
  });
});

describe("day to day", () => {
  it("sold out only lasts the shop day", () => {
    const pala = itemId("ပလာတာ");
    const yesterday = Date.now() - 86400_000;
    shop.setSoldOut(d, pala, true, yesterday);
    const t = shop.openTable(d, 12, waiter);
    expect(() => shop.sendRound(d, t, waiter, [{ id: "y", itemId: pala, qty: 1, optionIds: [] }])).not.toThrow();
    shop.setSoldOut(d, pala, true);
    expect(() => shop.sendRound(d, t, waiter, [{ id: "y2", itemId: pala, qty: 1, optionIds: [] }])).toThrow("sold out");
  });

  it("a resend of a round that already went in still says ok after the table closed", () => {
    const t = shop.openTable(d, 12, waiter);
    const round = [{ id: "r", itemId: itemId("ပလာတာ"), qty: 1, optionIds: [] }];
    shop.sendRound(d, t, waiter, round);
    shop.markReady(d, "r");
    shop.markServed(d, "r", waiter);
    pay(t);
    expect(shop.sendRound(d, t, waiter, round)).toEqual({ round: null, added: 0 });
  });
});

describe("checking what a tablet sends", () => {
  const send = (tab: number, id: string, item: string, optionIds: number[], qty = 1) =>
    shop.sendRound(d, tab, waiter, [{ id, itemId: itemId(item), qty, optionIds }]);

  it("rejects the same choice twice", () => {
    const tab = shop.openTable(d, 1, waiter);
    const ids = picks("ရှမ်းခေါက်ဆွဲ");
    expect(code(() => send(tab, "a", "ရှမ်းခေါက်ဆွဲ", [...ids, ids[0]]))).toBe("dup_option");
  });

  it("rejects two choices from a pick-one group but allows several extras", () => {
    const tab = shop.openTable(d, 1, waiter);
    const both = [optionId("ရှမ်းခေါက်ဆွဲ", "ဆန်ခေါက်ဆွဲ"), optionId("ရှမ်းခေါက်ဆွဲ", "ဂျုံခေါက်ဆွဲ")];
    expect(code(() => send(tab, "a", "ရှမ်းခေါက်ဆွဲ", both))).toBe("too_many_options");
    expect(code(() => send(tab, "b", "မုန့်ဟင်းခါး", [optionId("မုန့်ဟင်းခါး", "အီကြာကွေးနဲ့"), optionId("မုန့်ဟင်းခါး", "ဘဲဥနဲ့")]))).toBe("none");
  });

  it("rejects a pick-one group with no answer", () => {
    const tab = shop.openTable(d, 1, waiter);
    expect(code(() => send(tab, "a", "ရှမ်းခေါက်ဆွဲ", [optionId("ရှမ်းခေါက်ဆွဲ", "ဘဲဥနဲ့")]))).toBe("option_missing");
    expect(code(() => send(tab, "b", "လက်ဖက်ရည်", picks("လက်ဖက်ရည်").slice(0, 1)))).toBe("option_missing");
    expect(code(() => send(tab, "c", "လက်ဖက်ရည်", picks("လက်ဖက်ရည်")))).toBe("none");
  });

  it("keeps quantity between 1 and 99", () => {
    const tab = shop.openTable(d, 1, waiter);
    expect(code(() => send(tab, "a", "ပလာတာ", [], 0))).toBe("bad_qty");
    expect(code(() => send(tab, "b", "ပလာတာ", [], 100))).toBe("bad_qty");
    expect(code(() => send(tab, "c", "ပလာတာ", [], 99))).toBe("none");
  });
});

describe("tables that can't take the change", () => {
  const order = (tab: number, id: string) => shop.sendRound(d, tab, waiter, [{ id, itemId: itemId("ပလာတာ"), qty: 1, optionIds: [] }]);

  it("won't merge a table into itself", () => {
    const tab = shop.openTable(d, 1, waiter);
    expect(code(() => shop.mergeTab(d, tab, tab))).toBe("same_tab");
  });

  it("won't move onto a busy, missing or removed table", () => {
    const a = shop.openTable(d, 1, waiter);
    shop.openTable(d, 2, waiter);
    d.prepare("update tables set active = 0 where id = 3").run();
    expect(code(() => shop.moveTab(d, a, 2))).toBe("table_busy");
    expect(code(() => shop.moveTab(d, a, 1))).toBe("table_busy");
    expect(code(() => shop.moveTab(d, a, 3))).toBe("no_table");
    expect(code(() => shop.moveTab(d, a, 9999))).toBe("no_table");
  });

  it("won't split, note or ask to cancel on a closed tab", () => {
    const tab = shop.openTable(d, 1, waiter);
    order(tab, "z1");
    shop.markReady(d, "z1");
    shop.markServed(d, "z1", waiter);
    pay(tab);
    expect(code(() => shop.splitTab(d, tab, waiter))).toBe("tab_closed");
    expect(code(() => shop.setTabNote(d, tab, "hi"))).toBe("tab_closed");
    expect(code(() => shop.askCancel(d, "z1", 1, waiter))).toBe("tab_closed");
  });

  it("a line that moved with a merge can still be cancelled", () => {
    const a = shop.openTable(d, 1, waiter);
    const b = shop.openTable(d, 2, waiter);
    order(a, "m1");
    shop.mergeTab(d, a, b);
    expect(code(() => shop.askCancel(d, "m1", 1, waiter))).toBe("none");
  });
});

describe("serving by mistake and taking off", () => {
  function served(table: number, id: string, qty = 1, now = 1_000_000) {
    const tab = shop.openTable(d, table, waiter);
    shop.sendRound(d, tab, waiter, [{ id, itemId: itemId("ပလာတာ"), qty, optionIds: [] }]);
    shop.markReady(d, id);
    shop.markServed(d, id, waiter, now);
    return tab;
  }

  it("puts a served line back to ready, but only for 10 minutes and while the table is open", () => {
    const tab = served(1, "u1");
    shop.unserve(d, "u1", 1_000_000 + 5 * 60_000);
    expect(lineStatus("u1")).toBe("ready");
    expect(code(() => shop.unserve(d, "u1"))).toBe("bad_state");
    shop.markServed(d, "u1", waiter, 1_000_000);
    expect(code(() => shop.unserve(d, "u1", 1_000_000 + 11 * 60_000))).toBe("too_old");
    pay(tab);
    expect(code(() => shop.unserve(d, "u1", 1_000_000 + 60_000))).toBe("tab_closed");
  });

  it("serves many, skipping what isn't ready or has a cancel waiting", () => {
    const tab = shop.openTable(d, 2, waiter);
    shop.sendRound(d, tab, waiter, [
      { id: "s1", itemId: itemId("ပလာတာ"), qty: 1, optionIds: [] },
      { id: "s2", itemId: itemId("ပလာတာ"), qty: 1, optionIds: [] },
      { id: "s3", itemId: itemId("ပလာတာ"), qty: 1, optionIds: [] },
    ]);
    shop.markReady(d, "s1");
    shop.markReady(d, "s2");
    shop.askCancel(d, "s2", 1, waiter);
    expect(shop.markServedMany(d, ["s1", "s2", "s3", "s1", "nope"], waiter)).toEqual(["s1"]);
    expect(lineStatus("s2")).toBe("ready");
    expect(lineStatus("s3")).toBe("queued");
  });

  it("takes a served line off the bill and keeps it with who and why", () => {
    const tab = served(3, "t1", 2);
    const before = shop.billTotal(d, tab);
    shop.takeOff(d, "t1", 1, " spilled ", 5);
    expect(shop.billTotal(d, tab)).toBe(before / 2);
    const c = d.prepare("select status, why, decided_by from cancels where line_id = 't1'").get() as Record<string, unknown>;
    expect(c).toEqual({ status: "accepted", why: "spilled", decided_by: 5 });
    expect(lineStatus("t1")).toBe("served");
    expect(code(() => shop.takeOff(d, "t1", 2, null, 5))).toBe("bad_qty");
    shop.takeOff(d, "t1", 1, "wrong dish", 5);
    expect(shop.billTotal(d, tab)).toBe(0);
    pay(tab);
    expect(code(() => shop.takeOff(d, "t1", 1, "wrong dish", 5))).toBe("tab_closed");
  });

  it("only takes off what was served", () => {
    const tab = shop.openTable(d, 4, waiter);
    shop.sendRound(d, tab, waiter, [{ id: "q1", itemId: itemId("ပလာတာ"), qty: 1, optionIds: [] }]);
    expect(code(() => shop.takeOff(d, "q1", 1, null, 5))).toBe("bad_state");
  });
});

describe("paid list", () => {
  function served(table: number, id: string, qty = 1) {
    const tab = shop.openTable(d, table, waiter);
    shop.sendRound(d, tab, waiter, [{ id, itemId: itemId("ပလာတာ"), qty, optionIds: [] }]);
    shop.markReady(d, id);
    shop.markServed(d, id, waiter);
    return tab;
  }
  const today = () => shop.dayStart();

  it("lists today's bills without lines, and gives the lines for one", () => {
    const a = served(1, "p1", 2);
    pay(a);
    const b = served(2, "p2");
    pay(b);
    const list = paidSince(d, today());
    expect(list.map((p) => p.tabId).sort()).toEqual([a, b].sort());
    expect(list[0]).not.toHaveProperty("lines");
    const bill = paidBill(d, a, today());
    expect(bill?.total).toBe(shop.billTotal(d, a));
    expect(bill?.lines.map((l) => [l.id, l.qty])).toEqual([["p1", 2]]);
  });

  it("gives nothing for an open table, an empty one or one from before today", () => {
    const open = served(1, "o1");
    expect(paidBill(d, open, today())).toBeNull();
    const empty = shop.openTable(d, 2, waiter);
    shop.closeTab(d, empty, { methodId: null, expect: 0 }, waiter);
    expect(paidBill(d, empty, today())).toBeNull();
    const old = served(3, "y1");
    pay(old, today() - 3600_000);
    expect(paidBill(d, old, today())).toBeNull();
    expect(paidSince(d, today())).toEqual([]);
    expect(paidBill(d, 9999, today())).toBeNull();
  });

  it("keeps a bill that was all taken off, and works out the total for old bills that have none", () => {
    const off = served(1, "f1");
    shop.takeOff(d, "f1", 1, "spilled", 5);
    pay(off);
    expect(paidBill(d, off, today())?.lines[0]).toMatchObject({ qty: 0, takenOff: 1, offWhy: "spilled" });
    const t = served(2, "n1", 3);
    shop.takeOff(d, "n1", 1, "wrong dish", 5);
    pay(t);
    d.prepare("update tabs set total = null where id = ?").run(t);
    const price = (d.prepare("select price from items where name = 'ပလာတာ'").get() as { price: number }).price;
    expect(paidSince(d, today()).find((p) => p.tabId === t)?.total).toBe(price * 2);
    expect(paidSince(d, today()).map((p) => p.tabId)).toContain(off);
  });
});

describe("bill log", () => {
  it("keeps who took something off, put it back, reopened and changed the method", () => {
    const t = shop.openTable(d, 14, waiter);
    shop.sendRound(d, t, waiter, [{ id: "g", itemId: itemId("ပလာတာ"), qty: 2, optionIds: [] }]);
    shop.markReady(d, "g");
    shop.markServed(d, "g", waiter);
    const full = shop.billTotal(d, t);
    expect(() => shop.takeOff(d, "g", 1, "  ", 5)).toThrow("reason");
    const c = shop.takeOff(d, "g", 1, "spilled", 5);
    expect(shop.billTotal(d, t)).toBe(full / 2);
    shop.undoTakeOff(d, c, 5);
    expect(shop.billTotal(d, t)).toBe(full);
    expect(() => shop.undoTakeOff(d, c, 5)).toThrow("not found");
    pay(t);
    shop.changePayMethod(d, t, 2, 5);
    shop.reopenTab(d, t, 1);
    const log = d.prepare("select what, by, amount, detail from bill_log order by id").all() as { what: string; by: number; amount: number; detail: string }[];
    expect(log.map((l) => [l.what, l.by, l.amount])).toEqual([["off", 5, full / 2], ["off_undone", 5, full / 2], ["method", 5, full], ["reopen", 1, full]]);
    expect(log[2].detail).toBe("ငွေသား → KBZPay");
  });
});

it("leaves a trace when the till cancels instead of the kitchen", () => {
  const t = shop.openTable(d, 15, waiter);
  shop.sendRound(d, t, waiter, [{ id: "h", itemId: itemId("ပလာတာ"), qty: 2, optionIds: [] }]);
  const worth = shop.billTotal(d, t);
  const till = d.prepare("select id from staff where role = 'cashier'").get()!.id as number;
  shop.decideCancel(d, shop.askCancel(d, "h", 2, till), true, till);
  shop.closeTab(d, t, { methodId: null, expect: 0 }, till);
  const log = d.prepare("select what, amount from bill_log order by id").all() as { what: string; amount: number }[];
  expect(log.map((l) => [l.what, l.amount])).toEqual([["cancelled", worth], ["empty", worth]]);
});

it("never gives two bags the same number in a day", () => {
  const a = shop.newTakeaway(d, waiter);
  const b = shop.newTakeaway(d, waiter);
  shop.moveTab(d, a.tabId, 16);
  expect(shop.newTakeaway(d, waiter).label).toBe(String(Number(b.label) + 1));
});

it("serving twice is fine, but the counter can't take back what already went out", () => {
  const t = shop.openTable(d, 17, waiter);
  shop.sendRound(d, t, waiter, [{ id: "v", itemId: itemId("ပလာတာ"), qty: 1, optionIds: [] }]);
  shop.markReady(d, "v");
  shop.markServed(d, "v", waiter);
  expect(() => shop.markServed(d, "v", waiter)).not.toThrow();
  expect(() => shop.undoReady(d, "v")).toThrow("not ready");
});

it("doesn't reuse the number of a takeaway still waiting from yesterday", () => {
  const day = 24 * 3600_000;
  const old = shop.newTakeaway(d, waiter, Date.now() - day);
  expect(shop.newTakeaway(d, waiter).label).not.toBe(old.label);
});
