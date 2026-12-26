import { describe, it, expect, beforeEach } from "vitest";
import { openDb, type DB } from "./db";
import { groupLines } from "./lines";
import { receiptFor } from "./receipt";
import { seed } from "./seed";
import * as shop from "./shop";
import type { Line } from "./views";

const waiter = 3;
const cashier = { role: "cashier", canClose: true } as const;
let d: DB;

function line(over: Partial<Line>): Line {
  return {
    id: "a",
    round: 1,
    itemId: 1,
    name: "ပလာတာ",
    station: "food",
    qty: 1,
    pieces: 0,
    unused: 0,
    servedAt: null,
    pendingCancel: 0,
  changing: false,
    takenOff: 0,
    cancelId: null,
    unitPrice: 1000,
    options: [],
    note: null,
    parcel: false,
    status: "served",
    createdAt: 0,
    readyAt: null,
    waiterName: null,
    ...over,
  };
}

describe("groupLines", () => {
  it("merges the same thing from two rounds", () => {
    const rows = groupLines([line({ id: "a", qty: 2 }), line({ id: "b", qty: 1, round: 2 })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ qty: 3, takenOff: 0 });
  });

  it("shows 3 ordered with 1 taken off as 2 paid and 1 struck", () => {
    const rows = groupLines([line({ qty: 2, takenOff: 1 })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ qty: 2, takenOff: 1 });
  });

  it("keeps a fully taken off line with qty 0", () => {
    const rows = groupLines([line({ qty: 0, takenOff: 2 })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ qty: 0, takenOff: 2 });
  });

  it("adds taken off across merged rounds", () => {
    const rows = groupLines([line({ id: "a", qty: 0, takenOff: 1 }), line({ id: "b", qty: 2, takenOff: 1, round: 2 })]);
    expect(rows[0]).toMatchObject({ qty: 2, takenOff: 2 });
  });

  it("still drops cancelled lines and lines that were cancelled before serving", () => {
    expect(groupLines([line({ status: "cancelled", qty: 0, takenOff: 1 })])).toEqual([]);
    expect(groupLines([line({ status: "queued", qty: 0, takenOff: 1 })])).toEqual([]);
  });
});

describe("receipt with take offs", () => {
  beforeEach(() => {
    d = openDb(":memory:");
    seed(d);
  });

  function served(id: string, qty: number) {
    const item = d.prepare("select id, price from items where name = 'ပလာတာ'").get() as { id: number; price: number };
    const tab = shop.openTable(d, 1, waiter);
    shop.sendRound(d, tab, waiter, [{ id, itemId: item.id, qty, optionIds: [] }]);
    shop.markReady(d, id);
    shop.markServed(d, id, waiter);
    return { tab, price: item.price };
  }
  const total = (tab: number) => {
    const r = receiptFor(d, tab, cashier);
    if ("error" in r) throw new Error(r.error);
    return r.receipt;
  };

  it("leaves the taken off part out of the total but keeps the line", () => {
    const { tab, price } = served("x", 3);
    shop.takeOff(d, "x", 1, "spilled", 5);
    const r = total(tab);
    expect(r.total).toBe(price * 2);
    expect(groupLines(r.lines)[0]).toMatchObject({ qty: 2, takenOff: 1 });
  });

  it("totals 0 when everything is taken off and the line is still listed", () => {
    const { tab } = served("x", 2);
    shop.takeOff(d, "x", 2, "wrong dish", 5);
    const r = total(tab);
    expect(r.total).toBe(0);
    expect(groupLines(r.lines)[0]).toMatchObject({ qty: 0, takenOff: 2 });
  });

  it("closes a fully taken off tab with no payment method", () => {
    const { tab } = served("x", 1);
    shop.takeOff(d, "x", 1, "wrong dish", 5);
    shop.closeTab(d, tab, { methodId: null, expect: 0 }, 5);
    const row = d.prepare("select status, total from tabs where id = ?").get(tab) as { status: string; total: number };
    expect(row).toEqual({ status: "closed", total: 0 });
  });
});
