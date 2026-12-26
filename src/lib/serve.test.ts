import { describe, it, expect, beforeEach } from "vitest";
import * as admin from "./admin";
import { topItems } from "./days";
import { openDb, type DB } from "./db";
import { dayHistory } from "./history";
import { lineTimes } from "./lines";
import { seed } from "./seed";
import * as shop from "./shop";
import { board, kitchen, menu, ready, tab as tabView } from "./views";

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
