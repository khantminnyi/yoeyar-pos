import { beforeEach, describe, expect, it } from "vitest";
import { openDb, type DB } from "./db";
import { dayHistory } from "./history";
import { seed } from "./seed";
import * as shop from "./shop";

let d: DB;
const waiter = 3;
const counter = 5;
const itemId = (name: string) => (d.prepare("select id from items where name = ?").get(name) as { id: number }).id;
const at = (min: number) => shop.dayStart(Date.now()) + 2 * 3600_000 + min * 60_000;

beforeEach(() => {
  d = openDb(":memory:");
  seed(d);
});

describe("order history", () => {
  it("tells a table's day in order, ready one at a time included", () => {
    const t = shop.openTable(d, 4, waiter, at(0));
    shop.sendRound(d, t, waiter, [{ id: "p", itemId: itemId("ပလာတာ"), qty: 2, optionIds: [] }], at(1));
    const one = shop.markReadyOne(d, "p", counter, at(6));
    shop.markReadyOne(d, "p", counter, at(9));
    shop.markServedMany(d, ["p", one], waiter, at(10));
    shop.closeTab(d, t, { methodId: 1, expect: shop.billTotal(d, t) }, 6, at(30));

    const [v] = dayHistory(d, shop.dayStart(at(0)));
    expect(v.tabId).toBe(t);
    expect(v.steps.map((s) => s.what)).toEqual(["order", "ready", "ready", "served", "served", "paid"]);
    expect(v.steps[0]).toMatchObject({ qty: 2, name: "ပလာတာ" });
    expect(v.steps.filter((s) => s.what === "ready").map((s) => (s.what === "ready" ? s.took : 0))).toEqual([5, 8]);
    expect(v.steps.at(-1)).toMatchObject({ what: "paid", amount: shop.billTotal(d, t) });
  });

  it("shows a cancel and who answered it", () => {
    const t = shop.openTable(d, 4, waiter, at(0));
    shop.sendRound(d, t, waiter, [{ id: "p", itemId: itemId("ပလာတာ"), qty: 2, optionIds: [] }], at(1));
    shop.decideCancel(d, shop.askCancel(d, "p", 1, waiter, at(2)), true, counter, at(3));
    const [v] = dayHistory(d, shop.dayStart(at(0)));
    expect(v.steps.map((s) => s.what)).toEqual(["order", "cancelAsk", "cancelYes"]);
  });

  it("leaves out other days", () => {
    const t = shop.openTable(d, 4, waiter, at(0));
    shop.closeTab(d, t, { methodId: null, expect: 0 }, 6, at(5));
    expect(dayHistory(d, shop.dayStart(at(0)) + 86400_000)).toEqual([]);
  });
});
