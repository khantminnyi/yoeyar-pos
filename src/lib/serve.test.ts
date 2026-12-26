import { describe, it, expect, beforeEach } from "vitest";
import * as admin from "./admin";
import { topItems } from "./days";
import { openDb, type DB } from "./db";
import { dayHistory } from "./history";
import { lineTimes } from "./lines";
import { seed } from "./seed";
import * as shop from "./shop";
import { board, decisions, kitchen, menu, ready, tab as tabView } from "./views";

let d: DB;
const waiter = 3;
let food: number;

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof shop.ShopError) return e.code;
    throw e;
  }
  return "none";
};
const add = (over: Partial<admin.EditItem> = {}) =>
  admin.saveItem(d, { categoryId: food, name: "စမူဆာ", price: 2000, parcelExtra: 0, popular: false, active: true, station: null, pieces: 0, groups: [], ...over });
const order = (itemId: number, qty = 1, id = "a") => {
  const t = shop.openTable(d, 1, waiter);
  shop.sendRound(d, t, waiter, [{ id, itemId, qty, optionIds: [] }]);
  return t;
};
const line = (t: number, id = "a") => tabView(d, t)!.lines.find((l) => l.id === id)!;

beforeEach(() => {
  d = openDb(":memory:");
  seed(d);
  food = admin.saveCategory(d, { name: "အခြား", station: "food" });
});

describe("where an item goes", () => {
  it("skips the counters and is ready at once when the waiter takes it", () => {
    const t = order(add({ station: "self" }));
    expect(ready(d).map((r) => [r.id, r.station])).toEqual([["a", "self"]]);
    expect(kitchen(d, "food").tickets).toHaveLength(0);
    shop.markServed(d, "a", waiter);
    expect(line(t).status).toBe("served");
  });

  it("follows the category until the item says otherwise", () => {
    const plain = add();
    const own = add({ name: "လက်ဖက်သုပ်", station: "drink" });
    const goes = (id: number) => menu(d).items.find((i) => i.id === id)!.station;
    expect([goes(plain), goes(own)]).toEqual(["food", "drink"]);
    admin.saveCategory(d, { id: food, name: "အခြား", station: "self" });
    expect([goes(plain), goes(own)]).toEqual(["self", "drink"]);
    // the kitchen can still say it ran out
    expect(shop.stationOfItem(d, plain)).toBe("food");
    admin.saveCategory(d, { id: food, name: "အခြား", station: "drink" });
    expect(goes(plain)).toBe("drink");
  });

  it("cancels without asking anyone when no counter has it", () => {
    const t = order(add({ station: "self" }), 2);
    shop.askCancel(d, "a", 1, waiter);
    expect(line(t).qty).toBe(1);
    shop.askCancel(d, "a", 1, waiter);
    expect(line(t).status).toBe("cancelled");
    expect(shop.billTotal(d, t)).toBe(0);
  });
});

describe("paid by the piece", () => {
  it("only charges what was used and can be counted again", () => {
    const t = order(add({ station: "self", pieces: 4 }));
    expect(line(t)).toMatchObject({ qty: 4, unitPrice: 500, pieces: 4 });
    expect(shop.billTotal(d, t)).toBe(2000);
    expect(code(() => shop.countUsed(d, "a", 2, waiter))).toBe("bad_state");
    shop.markServed(d, "a", waiter);
    shop.countUsed(d, "a", 3, waiter);
    shop.countUsed(d, "a", 2, waiter);
    expect(shop.billTotal(d, t)).toBe(1000);
    expect(line(t)).toMatchObject({ qty: 2, unused: 2 });
    shop.countUsed(d, "a", 4, waiter);
    expect(shop.billTotal(d, t)).toBe(2000);
    expect(code(() => shop.countUsed(d, "a", 5, waiter))).toBe("bad_qty");
    shop.countUsed(d, "a", 0, waiter);
    expect(shop.billTotal(d, t)).toBe(0);
  });

  it("keeps something taken off the bill out of the count", () => {
    const t = order(add({ station: "self", pieces: 4 }));
    shop.markServed(d, "a", waiter);
    shop.takeOff(d, "a", 1, "ဖိတ်ကျသွားတယ်", 1);
    expect(code(() => shop.countUsed(d, "a", 4, waiter))).toBe("bad_qty");
    shop.countUsed(d, "a", 1, waiter);
    shop.countUsed(d, "a", 3, waiter);
    expect(shop.billTotal(d, t)).toBe(1500);
  });

  it("leaves one line in the history for a few taps in a row", () => {
    order(add({ station: "self", pieces: 4 }));
    shop.markServed(d, "a", waiter);
    for (const n of [3, 2, 1]) shop.countUsed(d, "a", n, waiter);
    const steps = dayHistory(d, shop.dayStart())[0].steps.filter((s) => s.what === "counted");
    expect(steps).toMatchObject([{ detail: "စမူဆာ 4 → 1", amount: 1500 }]);
  });

  it("keeps a count for each line, and ranks by plates", () => {
    const id = add({ station: "self", pieces: 4 });
    const t = order(id);
    shop.sendRound(d, t, waiter, [{ id: "b", itemId: id, qty: 1, optionIds: [] }]);
    shop.markServedMany(d, ["a", "b"], waiter);
    shop.countUsed(d, "a", 2, waiter);
    shop.countUsed(d, "b", 3, waiter);
    const all = dayHistory(d, shop.dayStart())[0].steps.filter((s) => s.what === "counted");
    expect(all).toHaveLength(2);
    shop.closeTab(d, t, { methodId: 1, expect: 2500 }, 1);
    expect(topItems(d, 0, Date.now() + 1000, 5)).toMatchObject([{ qty: 1, money: 2500 }]);
  });

  it("comes off the counter as a whole plate", () => {
    const t = order(add({ pieces: 4 }));
    expect(shop.markReadyOne(d, "a")).toBe("a");
    expect(line(t)).toMatchObject({ status: "ready", qty: 4 });
  });

  it("needs a price that splits evenly", () => {
    expect(code(() => add({ price: 1000, pieces: 3 }))).toBe("uneven");
    expect(code(() => add({ pieces: 4, parcelExtra: 50 }))).toBe("uneven");
    const group = { name: "အရွယ်", multi: false, options: [{ name: "ကြီး", price: 50, isDefault: false }] };
    expect(code(() => add({ pieces: 4, groups: [group] }))).toBe("uneven");
    const id = add({ pieces: 4 });
    expect(admin.addGroupTo(d, group, [id])).toEqual({ added: 0, skipped: 1 });
    expect(code(() => admin.patchItem(d, id, { price: 2001 }))).toBe("uneven");
  });
});

describe("tables of your own", () => {
  it("shows who looks after a table, and drops people who left", () => {
    const s = { name: "မြ", role: "waiter" as const, active: true, canClose: false, pin: "9999" };
    const id = admin.saveStaff(d, { ...s, tableIds: [1, 2] })!;
    const on = () => board(d).filter((t) => t.staffIds.includes(id)).map((t) => t.id);
    expect(on()).toEqual([1, 2]);
    // saving without the list leaves it alone
    admin.saveStaff(d, { ...s, id });
    expect(on()).toEqual([1, 2]);
    order(add({ station: "self" }));
    expect(ready(d)[0]).toMatchObject({ staffIds: [id], sentBy: waiter });
    admin.saveStaff(d, { ...s, id, active: false });
    expect(on()).toEqual([]);
  });
});

describe("times on a line", () => {
  const at = Date.UTC(2026, 11, 25, 5, 30);
  const min = (n: number) => at + n * 60_000;
  const l = { status: "served" as const, station: "food" as const, createdAt: at, readyAt: min(8), servedAt: min(11) };
  it("counts both from the order", () => {
    expect(lineTimes(l, min(60))).toEqual(["12:00 က မှာတာ", "8 မိနစ်နဲ့ ရပြီ", "11 မိနစ်နဲ့ ပေးပြီး"]);
    expect(lineTimes({ ...l, status: "queued", readyAt: null, servedAt: null }, min(12))).toEqual(["12:00 က မှာတာ", "မှာထားတာ 12 မိနစ်"]);
  });
});

describe("changing a sent line", () => {
  const cook = 1;
  const setup = () => {
    const id = add({
      price: 3000,
      station: "food",
      groups: [{ name: "အသား", multi: false, options: [{ name: "ပါ", price: 0, isDefault: true }, { name: "မပါ", price: -500, isDefault: false }] }],
    });
    const [meat, none] = menu(d).items.find((i) => i.id === id)!.groups[0].options.map((o) => o.id);
    const { tabId } = shop.newTakeaway(d, waiter);
    shop.sendRound(d, tabId, waiter, [{ id: "x", itemId: id, qty: 2, optionIds: [meat] }], 1000);
    const ask = () => shop.askChange(d, "x", 2, { id: "x", itemId: id, qty: 2, optionIds: [none] }, waiter);
    return { id, tabId, ask };
  };

  it("shows the counter old and new, and changes nothing until it says yes", () => {
    const { tabId, ask } = setup();
    const c = ask();
    const k = kitchen(d, "food");
    expect(k.cancels[0].to).toMatchObject({ qty: 2, options: [{ name: "မပါ" }] });
    expect(k.tickets[0].lines.map((l) => [l.id, l.changing])).toEqual([["x", true]]);
    expect(shop.billTotal(d, tabId)).toBe(6000);

    shop.decideCancel(d, c, true, cook);
    expect(shop.billTotal(d, tabId)).toBe(5000);
    // the old one is replaced, not listed as cancelled, and the new one keeps its place in the queue
    const now = tabView(d, tabId)!.lines;
    expect(now).toHaveLength(1);
    expect(now[0]).toMatchObject({ status: "queued", qty: 2, createdAt: 1000, unitPrice: 2500 });
  });

  it("leaves the line alone on a no", () => {
    const { tabId, ask } = setup();
    shop.decideCancel(d, ask(), false, cook);
    expect(tabView(d, tabId)!.lines).toMatchObject([{ id: "x", status: "queued", qty: 2, changing: false }]);
    expect(decisions(d, waiter, 0)).toMatchObject([{ accepted: false, change: true }]);
    // and it can be asked again
    shop.decideCancel(d, ask(), true, cook);
    expect(shop.billTotal(d, tabId)).toBe(5000);
  });

  it("won't change to another item, or once it's served", () => {
    const { ask } = setup();
    const other = add({ name: "တခြား" });
    expect(code(() => shop.askChange(d, "x", 2, { id: "x", itemId: other, qty: 1, optionIds: [] }, waiter))).toBe("bad_input");
    shop.markReadyMany(d, ["x"], cook);
    shop.markServed(d, "x", waiter);
    expect(code(ask)).toBe("bad_state");
  });

  it("won't bring back a cup that already moved on, or ask two things at once", () => {
    const { tabId, ask } = setup();
    shop.markReadyOne(d, "x", cook);
    expect(code(ask)).toBe("stale");
    shop.askCancel(d, "x", 1, waiter);
    expect(code(ask)).toBe("cancel_pending");
    expect(shop.billTotal(d, tabId)).toBe(6000);
  });

  it("logs a changed then cancelled dish once when the table closes at 0", () => {
    const { tabId, ask } = setup();
    shop.decideCancel(d, ask(), true, cook);
    const l = tabView(d, tabId)!.lines[0];
    shop.decideCancel(d, shop.askCancel(d, l.id, 2, waiter), true, cook);
    shop.closeTab(d, tabId, { methodId: null, expect: 0 }, 1);
    expect(d.prepare("select amount from bill_log where what = 'empty'").get()).toEqual({ amount: 5000 });
  });

  it("tells the owner it changed, not that two were ordered", () => {
    const { ask } = setup();
    shop.decideCancel(d, ask(), true, cook);
    const what = dayHistory(d, shop.dayStart()).flatMap((v) => v.steps.map((s) => s.what));
    expect(what.filter((w) => w === "order").length).toBe(1);
    expect(what).toContain("changeYes");
    expect(what).not.toContain("cancelYes");
  });
});

describe("choices that take money off", () => {
  const less = (price: number) => [{ name: "အသား", multi: true, options: [{ name: "မပါ", price, isDefault: false }] }];
  it("can't go below nothing, whichever end is edited", () => {
    expect(code(() => add({ price: 1000, groups: less(-1500) }))).toBe("below_zero");
    const id = add({ price: 1000, groups: less(-800) });
    expect(code(() => admin.patchItem(d, id, { price: 500 }))).toBe("below_zero");
    expect(admin.addGroupTo(d, { ...less(-300)[0], name: "ထပ်" }, [id])).toEqual({ added: 0, skipped: 1 });
  });
});

describe("slow and sold out, several at once", () => {
  const of = (id: number) => menu(d).items.find((i) => i.id === id)!;
  it("a slow one can still be ordered, a sold out one can't", () => {
    const [a, b] = [add({ name: "တစ်" }), add({ name: "နှစ်" })];
    shop.markItems(d, [a, b], [], { slow: 20 });
    expect([of(a).slow, of(b).slow, kitchen(d, "food").slow]).toEqual([20, 20, 2]);
    order(a);

    shop.markItems(d, [a, b], [], "out");
    expect(of(a)).toMatchObject({ soldOut: true, slow: 0 });
    expect(code(() => order(b, 1, "z"))).toBe("sold_out");

    shop.markItems(d, [a, b], [], "ok");
    expect(of(b)).toMatchObject({ soldOut: false, slow: 0 });
  });

  it("slow on everything leaves what ran out alone", () => {
    const [a, b] = [add({ name: "တစ်" }), add({ name: "နှစ်" })];
    shop.markItems(d, [a], [], "out");
    expect(shop.markItems(d, [a, b], [], { slow: 20 })).toEqual({ skipped: 1 });
    expect([of(a).soldOut, of(b).slow]).toEqual([true, 20]);
  });

  it("wears off by the next morning", () => {
    const id = add();
    shop.markItems(d, [id], [], { slow: 30 }, shop.dayStart() - 1000);
    expect(of(id).slow).toBe(0);
    expect(kitchen(d, "food").slow).toBe(0);
  });
});

describe("the same change on many dishes", () => {
  const all = (ids: number[]) => admin.view(d).items.filter((i) => ids.includes(i.id));
  it("changes only what was asked", () => {
    const ids = [add({ name: "တစ်", price: 1000 }), add({ name: "နှစ်", price: 2000, popular: true })];
    admin.bulkItems(d, ids, { station: "self", pieces: 4, priceBy: 200 });
    expect(all(ids)).toMatchObject([
      { price: 1200, pieces: 4, station: "self", popular: false },
      { price: 2200, pieces: 4, station: "self", popular: true },
    ]);
    // back to where the category goes, so it follows the category again
    admin.bulkItems(d, ids, { station: "food" });
    expect(all(ids).map((i) => i.station)).toEqual([null, null]);
  });

  it("moving to another category keeps the counter", () => {
    d.exec("insert into categories (id, name, station, sort) values (99, 'အအေး', 'drink', 99)");
    const id = add({ name: "တစ်" });
    admin.bulkItems(d, [id], { categoryId: 99 });
    expect(all([id])).toMatchObject([{ categoryId: 99, station: "food" }]);
    // same as the category is no exception, from the form too
    admin.saveItem(d, { ...all([id])[0], station: "drink" });
    expect(all([id])[0].station).toBeNull();
  });

  it("does none of them when one can't, and says which", () => {
    const ids = [add({ name: "တစ်", price: 1000 }), add({ name: "နှစ်", price: 1001 })];
    let err: unknown;
    try {
      admin.bulkItems(d, ids, { pieces: 4 });
    } catch (e) {
      err = e;
    }
    expect(err).toMatchObject({ code: "uneven", extra: { item: "နှစ်" } });
    expect(all(ids).map((i) => i.pieces)).toEqual([0, 0]);
  });
});

it("a table's clock is for what's still being made, not what's waiting to be brought", () => {
  const t = order(add());
  const row = () => board(d).find((b) => b.tabId === t)!;
  expect(row().oldestWaitingAt).not.toBeNull();
  shop.markReady(d, "a");
  expect(row()).toMatchObject({ waiting: 0, ready: 1, oldestWaitingAt: null });
});
