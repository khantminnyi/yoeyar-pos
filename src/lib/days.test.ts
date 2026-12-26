import { describe, it, expect, beforeEach } from "vitest";
import { openDb, type DB } from "./db";
import { seed } from "./seed";
import * as shop from "./shop";
import * as days from "./days";

let d: DB;
const owner = 1;
const cashier = 2;
const waiter = 3;
const cash = 1;
const kbz = 2;

// a clock time in Yangon on a day of december 2026
const at = (day: number, h: number, m = 0) => Date.UTC(2026, 11, day, h, m) - 6.5 * 3600_000;
const D10 = shop.dayStart(at(10, 12));

function item(name: string) {
  return d.prepare("select id, price from items where name = ?").get(name) as { id: number; price: number };
}

// closing wants everything served, the kitchen steps aren't what these tests are about
function serveAll(tab: number) {
  d.prepare("update lines set status = 'served' where tab_id = ? and status in ('queued','ready')").run(tab);
}

let n = 0;
// one table, one item, paid at a given time. returns the tab and what it came to
function sale(name: string, qty: number, methodId: number, when: number, table = 1) {
  const tab = shop.openTable(d, table, waiter, when - 60_000);
  shop.sendRound(d, tab, waiter, [{ id: `s${++n}`, itemId: item(name).id, qty, optionIds: [] }], when - 60_000);
  serveAll(tab);
  const total = shop.billTotal(d, tab);
  shop.closeTab(d, tab, { methodId, expect: total }, cashier, when);
  return { tab, total };
}

beforeEach(() => {
  d = openDb(":memory:");
  seed(d);
  n = 0;
});

describe("shop day boundary", () => {
  it("puts 4:59 in the old day and 5:00 in the new one", () => {
    const late = sale("ပလာတာ", 1, cash, at(11, 4, 59));
    const early = sale("ပလာတာ", 1, cash, at(11, 5, 0), 2);
    expect(days.summary(d, D10).total).toBe(late.total);
    expect(days.summary(d, D10 + days.DAY).total).toBe(early.total);
  });

  it("lists each day on its own", () => {
    sale("ပလာတာ", 1, cash, at(11, 4, 59));
    sale("ပလာတာ", 1, cash, at(11, 5, 0), 2);
    const r = days.range(d, D10, D10 + 2 * days.DAY, at(12, 9));
    expect(r.days.map((x) => x.start)).toEqual([D10 + days.DAY, D10]);
    expect(r.n).toBe(2);
  });
});

describe("expected cash", () => {
  it("adds cash bills only, not app pay", () => {
    const a = sale("ပလာတာ", 2, cash, at(10, 9));
    sale("ပလာတာ", 1, kbz, at(10, 10), 2);
    days.setOpening(d, 50_000, cashier, at(10, 8));
    const s = days.summary(d, D10);
    expect(s.cashBills).toBe(a.total);
    expect(s.expected).toBe(50_000 + a.total);
    expect(s.methods.map((m) => m.n)).toEqual(expect.arrayContaining([1, 1]));
    expect(s.total).toBe(a.total + item("ပလာတာ").price);
  });

  it("takes outs off and ins on, and ignores removed moves", () => {
    days.setOpening(d, 10_000, cashier, at(10, 8));
    days.addMove(d, { amount: 3000, out: true, note: "ရေခဲ" }, cashier, at(10, 9));
    days.addMove(d, { amount: 500, out: true, note: "မှား" }, cashier, at(10, 9, 5));
    days.addMove(d, { amount: 2000, out: false, note: "ဘဏ်က အကြွေ" }, cashier, at(10, 9, 10));
    let s = days.summary(d, D10);
    expect(s.expected).toBe(10_000 - 3500 + 2000);
    const wrong = s.moves.find((m) => m.note === "မှား")!;
    days.removeMove(d, wrong.id, owner, at(10, 9, 20));
    s = days.summary(d, D10);
    expect(s.expected).toBe(10_000 - 3000 + 2000);
    expect(s.moves).toHaveLength(3);
    expect(s.moves.find((m) => m.id === wrong.id)).toMatchObject({ removedAt: at(10, 9, 20), by: "ကိုကို", removedBy: "ဆိုင်ရှင်" });
    expect(() => days.removeMove(d, wrong.id, owner, at(10, 9, 30))).toThrow("no such move");
  });

  it("validates money and notes", () => {
    expect(() => days.setOpening(d, -1, cashier, at(10, 8))).toThrow("bad amount");
    expect(() => days.setOpening(d, 1.5, cashier, at(10, 8))).toThrow("bad amount");
    expect(() => days.setOpening(d, "5", cashier, at(10, 8))).toThrow("bad amount");
    expect(() => days.addMove(d, { amount: 0, out: true, note: "x" }, cashier, at(10, 9))).toThrow("bad amount");
    expect(() => days.addMove(d, { amount: 10, out: true, note: "  " }, cashier, at(10, 9))).toThrow("note needed");
    expect(() => days.addMove(d, { amount: 10, out: "yes", note: "x" }, cashier, at(10, 9))).toThrow("bad move");
  });
});

describe("cancels and skipped tabs", () => {
  it("leaves accepted cancels out of totals and top items", () => {
    const tab = shop.openTable(d, 1, waiter, at(10, 8));
    shop.sendRound(d, tab, waiter, [{ id: "c1", itemId: item("ပလာတာ").id, qty: 3, optionIds: [] }], at(10, 8));
    shop.decideCancel(d, shop.askCancel(d, "c1", 1, waiter, at(10, 8, 5)), true, 5, at(10, 8, 6));
    const total = shop.billTotal(d, tab);
    expect(total).toBe(2 * item("ပလာတာ").price);
    serveAll(tab);
    shop.closeTab(d, tab, { methodId: cash, expect: total }, cashier, at(10, 9));
    expect(days.summary(d, D10).total).toBe(total);
    expect(days.topItems(d, D10, D10 + days.DAY, 5)).toEqual([{ name: "ပလာတာ", qty: 2, money: total }]);
  });

  it("skips merged away tabs and empty ones", () => {
    const a = shop.openTable(d, 1, waiter, at(10, 8));
    const b = shop.openTable(d, 2, waiter, at(10, 8));
    shop.sendRound(d, a, waiter, [{ id: "m1", itemId: item("ပလာတာ").id, qty: 1, optionIds: [] }], at(10, 8));
    shop.mergeTab(d, a, b, at(10, 9));
    const empty = shop.openTable(d, 3, waiter, at(10, 9));
    shop.closeTab(d, empty, { methodId: null, expect: 0 }, cashier, at(10, 9, 5));
    serveAll(b);
    shop.closeTab(d, b, { methodId: cash, expect: shop.billTotal(d, b) }, cashier, at(10, 10));
    const s = days.summary(d, D10);
    expect(s.bills).toHaveLength(1);
    expect(s.total).toBe(item("ပလာတာ").price);
    expect(days.topItems(d, D10, D10 + days.DAY, 5)[0].qty).toBe(1);
  });

  it("counts a bill once after reopening and paying another way", () => {
    const first = sale("ပလာတာ", 1, cash, at(10, 9));
    expect(days.summary(d, D10).cashBills).toBe(first.total);
    shop.reopenTab(d, first.tab, 5, at(10, 9, 30));
    serveAll(first.tab);
    expect(days.summary(d, D10).total).toBe(0);
    shop.closeTab(d, first.tab, { methodId: kbz, expect: first.total }, cashier, at(10, 10));
    const s = days.summary(d, D10);
    expect(s.total).toBe(first.total);
    expect(s.cashBills).toBe(0);
    expect(s.methods).toHaveLength(1);
    expect(s.methods[0].cash).toBe(false);
  });
});

describe("closing the day", () => {
  it("keeps over and short against what was expected", () => {
    const a = sale("ပလာတာ", 2, cash, at(10, 9));
    days.setOpening(d, 20_000, cashier, at(10, 8));
    const out = days.closeDay(d, shop.dayStart(at(10, 22)), 20_000 + a.total - 500, "ငါးရာ လိုတယ်", cashier, at(10, 22));
    expect(out).toEqual({ expected: 20_000 + a.total, overShort: -500 });
    const s = days.summary(d, D10);
    expect(s.overShort).toBe(-500);
    expect(s.day?.note).toBe("ငါးရာ လိုတယ်");
    expect(s.day?.closedBy).toBe("ကိုကို");
    expect(s.changedSince).toBe(0);
  });

  it("refuses edits once closed but still takes bills, and shows the change", () => {
    days.setOpening(d, 1000, cashier, at(10, 8));
    days.closeDay(d, shop.dayStart(at(10, 22)), 1000, null, cashier, at(10, 22));
    expect(() => days.setOpening(d, 2000, cashier, at(10, 23))).toThrow("day is closed");
    expect(() => days.addMove(d, { amount: 5, out: true, note: "x" }, cashier, at(10, 23))).toThrow("day is closed");
    expect(() => days.closeDay(d, shop.dayStart(at(10, 23)), 1000, null, cashier, at(10, 23))).toThrow("day is closed");
    const late = sale("ပလာတာ", 1, cash, at(10, 23, 30));
    const s = days.summary(d, D10);
    expect(s.total).toBe(late.total);
    expect(s.changedSince).toBe(late.total);
    expect(s.overShort).toBe(0);
  });

  it("reopens a day and clears the count", () => {
    days.setOpening(d, 1000, cashier, at(10, 8));
    days.closeDay(d, shop.dayStart(at(10, 22)), 900, "x", cashier, at(10, 22));
    expect(() => days.reopenDay(d, D10, at(11, 9))).toThrow("not today");
    days.reopenDay(d, D10, at(10, 22, 30));
    const s = days.summary(d, D10);
    expect(s.day).toMatchObject({ openingCash: 1000, countedCash: null, expectedCash: null, closedAt: null });
    days.setOpening(d, 1200, cashier, at(10, 23));
    expect(() => days.reopenDay(d, D10, at(10, 23))).toThrow("not closed");
    expect(() => days.reopenDay(d, D10 + 1000)).toThrow("bad day");
  });

  it("lists open tables that still have money on them", () => {
    const busy = shop.openTable(d, 4, waiter, at(10, 9));
    shop.sendRound(d, busy, waiter, [{ id: "o1", itemId: item("ပလာတာ").id, qty: 2, optionIds: [] }], at(10, 9));
    shop.openTable(d, 5, waiter, at(10, 9));
    expect(days.openMoney(d)).toEqual([{ id: busy, label: "4", kind: "table", total: 2 * item("ပလာတာ").price }]);
  });
});

describe("history numbers", () => {
  it("builds per waiter, per hour and top items", () => {
    sale("ပလာတာ", 2, cash, at(10, 9, 10));
    sale("ပလာတာ", 1, kbz, at(10, 9, 50), 2);
    sale("နံပြား", 1, cash, at(11, 2, 0), 3);
    const s = days.dayDetail(d, D10);
    expect(days.byWaiter(s.bills)).toEqual([{ name: "မြ", n: 3, sum: s.total }]);
    expect(s.hours.map((h) => [h.hour, h.n])).toEqual([[9, 2], [2, 1]]);
    expect(s.items[0]).toMatchObject({ name: "ပလာတာ", qty: 3 });
  });

  it("averages over the days that sold something", () => {
    const a = sale("ပလာတာ", 1, cash, at(10, 9));
    const b = sale("ပလာတာ", 2, cash, at(13, 9), 2);
    const r = days.range(d, D10, D10 + 31 * days.DAY, at(14, 12));
    expect(r.dayCount).toBe(2);
    expect(r.average).toBe(Math.round((a.total + b.total) / 2));
    expect(days.range(d, D10 + days.DAY, D10 + 2 * days.DAY, at(14, 12))).toMatchObject({ dayCount: 0, average: 0 });
  });

  it("works out the ranges in Yangon time", () => {
    const now = at(10, 12);
    expect(days.rangeBounds("today", now)).toEqual({ from: D10, to: D10 + days.DAY });
    expect(days.rangeBounds("yesterday", now)).toEqual({ from: D10 - days.DAY, to: D10 });
    // 10 dec 2026 is a thursday
    expect(days.rangeBounds("week", now)).toEqual({ from: D10 - 3 * days.DAY, to: D10 + 4 * days.DAY });
    expect(days.rangeBounds("month", now)).toEqual({ from: at(1, 5), to: at(32, 5) });
    expect(days.rangeBounds("2026-02", now)).toEqual({ from: Date.UTC(2026, 1, 1, 5) - 6.5 * 3600_000, to: Date.UTC(2026, 2, 1, 5) - 6.5 * 3600_000 });
    expect(days.rangeBounds("2026-13", now)).toBeNull();
    expect(days.rangeBounds("soon", now)).toBeNull();
  });

  it("a bill at 4:30 on the 1st belongs to the month before", () => {
    sale("ပလာတာ", 1, cash, at(1, 4, 30));
    const dec = days.rangeBounds("2026-12", at(10, 12))!;
    const nov = days.rangeBounds("2026-11", at(10, 12))!;
    expect(days.range(d, dec.from, dec.to).n).toBe(0);
    expect(days.range(d, nov.from, nov.to).n).toBe(1);
  });
});

describe("bill log", () => {
  function served(id: string, tab: number, qty: number) {
    shop.sendRound(d, tab, waiter, [{ id, itemId: item("ပလာတာ").id, qty, optionIds: [] }], at(10, 8));
    d.prepare("update lines set status = 'served' where id = ?").run(id);
  }

  it("lists what was done in the day with who and table, net of undone", () => {
    const tab = shop.openTable(d, 6, waiter, at(10, 8));
    served("l1", tab, 3);
    const c1 = shop.takeOff(d, "l1", 1, "မှားလာ", cashier, at(10, 9));
    shop.takeOff(d, "l1", 1, "ချိုးသွား", cashier, at(10, 9, 5));
    shop.undoTakeOff(d, c1, cashier, at(10, 9, 10));
    shop.closeTab(d, tab, { methodId: cash, expect: shop.billTotal(d, tab) }, cashier, at(10, 10));
    shop.changePayMethod(d, tab, kbz, cashier, at(10, 11));
    shop.reopenTab(d, tab, owner, at(10, 12));
    const log = days.billLog(d, D10, D10 + days.DAY);
    expect(log.map((e) => e.what)).toEqual(["off", "off", "off_undone", "method", "reopen"]);
    expect(log[0]).toMatchObject({ label: "6", by: "ကိုကို", amount: item("ပလာတာ").price });
    expect(log[3].detail).toContain("→");
    expect(days.logTotals(log)).toEqual({ n: 5, offN: 1, offSum: item("ပလာတာ").price });
  });

  it("goes by when it was done, not when the bill was paid", () => {
    const tab = shop.openTable(d, 6, waiter, at(10, 8));
    served("l2", tab, 1);
    shop.takeOff(d, "l2", 1, "x", cashier, at(11, 4, 59));
    expect(days.billLog(d, D10, D10 + days.DAY)).toHaveLength(1);
    expect(days.billLog(d, D10 + days.DAY, D10 + 2 * days.DAY)).toHaveLength(0);
  });

  it("gives the lines of a paid bill with cancels taken off, and nothing for open or empty ones", () => {
    const tab = shop.openTable(d, 6, waiter, at(10, 8));
    served("l3", tab, 3);
    expect(days.billLines(d, tab)).toBeNull();
    shop.takeOff(d, "l3", 1, "x", cashier, at(10, 9));
    shop.closeTab(d, tab, { methodId: cash, expect: shop.billTotal(d, tab) }, cashier, at(10, 10));
    expect(days.billLines(d, tab)?.map((l) => [l.name, l.qty])).toEqual([["ပလာတာ", 2]]);
    expect(days.billLines(d, 9999)).toBeNull();
  });

  it("opens a day of 300 bills quickly", () => {
    const tabs = d.prepare("insert into tabs (table_id, status, waiter_id, opened_at, closed_at, total, pay_method, pay_method_id, closed_by) values (1, 'closed', ?, ?, ?, 1500, 'ငွေသား', 1, ?)");
    const lines = d.prepare("insert into lines (id, tab_id, round, item_id, name, station, qty, unit_price, status, created_at) values (?, ?, 1, ?, 'ပလာတာ', 'food', 2, 750, 'served', ?)");
    d.exec("begin");
    for (let i = 0; i < 300; i++) {
      const id = Number(tabs.run(waiter, at(10, 8), at(10, 6) + i * 60_000, cashier).lastInsertRowid);
      lines.run(`b${i}`, id, item("ပလာတာ").id, at(10, 8));
    }
    d.exec("commit");
    const t0 = performance.now();
    const detail = days.dayDetail(d, D10);
    expect(detail.bills).toHaveLength(300);
    expect(detail.items[0].qty).toBe(600);
    expect(performance.now() - t0).toBeLessThan(300);
  });
});

describe("a day nobody closed", () => {
  const D11 = D10 + days.DAY;
  const code = (f: () => unknown) => {
    try {
      f();
    } catch (e) {
      return (e as shop.ShopError).code;
    }
  };
  // sold on the 10th, went home without counting
  function forgot() {
    days.setOpening(d, 10_000, cashier, at(10, 7));
    const s = sale("ပလာတာ", 2, cash, at(10, 9));
    days.addMove(d, { amount: 500, out: true, note: "ရေခဲ" }, cashier, at(10, 10));
    return 10_000 + s.total - 500;
  }

  it("can be counted the next morning, with only its own money in the sum", () => {
    const expected = forgot();
    sale("ပလာတာ", 3, kbz, at(11, 6), 2);
    expect(days.today(d, at(11, 7)).missed).toEqual({ start: D10, openingCash: 10_000, expected, touched: false });
    expect(days.closeDay(d, D10, expected - 200, null, cashier, at(11, 7))).toEqual({ expected, overShort: -200 });
    const t = days.today(d, at(11, 7, 5));
    expect(t.missed).toBeNull();
    expect(t.lastCount).toBe(expected - 200);
    expect(t.day).toBeNull();
    expect(days.summary(d, D10)).toMatchObject({ overShort: -200, changedSince: 0 });
    expect(code(() => days.closeDay(d, D10, 1, null, cashier, at(11, 8)))).toBe("day_closed");
  });

  it("is too late once today's opening cash is saved", () => {
    forgot();
    days.setOpening(d, 5000, cashier, at(11, 6));
    expect(days.today(d, at(11, 7)).missed).toBeNull();
    expect(code(() => days.closeDay(d, D10, 1, null, cashier, at(11, 7)))).toBe("too_late");
  });

  it("is refused once cash came in or went out today, a removed move doesn't count", () => {
    forgot();
    days.addMove(d, { amount: 100, out: true, note: "x" }, cashier, at(11, 6));
    expect(code(() => days.closeDay(d, D10, 1, null, cashier, at(11, 7)))).toBe("cash_today");
    days.removeMove(d, days.summary(d, D11).moves[0].id, cashier, at(11, 7));
    expect(days.today(d, at(11, 7)).missed?.touched).toBe(false);
    sale("ပလာတာ", 1, cash, at(11, 8), 2);
    expect(days.today(d, at(11, 9)).missed?.touched).toBe(true);
    expect(code(() => days.closeDay(d, D10, 1, null, cashier, at(11, 9)))).toBe("cash_today");
  });

  it("only goes back to the last day that was open, over days off", () => {
    forgot();
    expect(days.today(d, at(14, 7)).missed?.start).toBe(D10);
    sale("ပလာတာ", 1, cash, at(12, 9));
    expect(days.today(d, at(14, 7)).missed?.start).toBe(D10 + 2 * days.DAY);
    expect(code(() => days.closeDay(d, D10, 1, null, cashier, at(14, 7)))).toBe("too_late");
    days.closeDay(d, D10 + 2 * days.DAY, 1, null, cashier, at(14, 7));
    expect(days.today(d, at(14, 8)).missed).toBeNull();
    expect(code(() => days.closeDay(d, D10, 1, null, cashier, at(14, 8)))).toBe("too_late");
  });

  it("is gone when the drawer was opened on a day in between", () => {
    forgot();
    days.setOpening(d, 5000, cashier, at(11, 6));
    expect(days.today(d, at(12, 6)).missed).toBeNull();
  });

  it("won't take a day that isn't one, or hasn't come yet", () => {
    forgot();
    for (const bad of [undefined, "1", D10 + 1000, D11 + days.DAY]) expect(code(() => days.closeDay(d, bad, 1, null, cashier, at(11, 7)))).toBe("bad_day");
  });

  it("is marked in the list, today isn't", () => {
    forgot();
    sale("ပလာတာ", 1, cash, at(11, 9));
    days.addMove(d, { amount: 100, out: true, note: "x" }, cashier, at(9, 6));
    const r = days.range(d, D10 - days.DAY, D11 + days.DAY, at(11, 12));
    expect(r.days.map((x) => [x.start, x.missed])).toEqual([[D11, false], [D10, true], [D10 - days.DAY, true]]);
  });

  it("keeps who saved the first opening cash", () => {
    days.setOpening(d, 1000, cashier, at(10, 7));
    days.setOpening(d, 2000, owner, at(10, 8));
    expect(days.summary(d, D10).day).toMatchObject({ openingCash: 2000, openingBy: "ကိုကို" });
  });
});

describe("opening cash", () => {
  const floats = (day = D10) => days.billLog(d, day, day + days.DAY).filter((e) => e.what === "float");

  it("is free the first time, every change after that is logged with who", () => {
    days.setOpening(d, 50_000, cashier, at(10, 7));
    days.setOpening(d, 50_000, cashier, at(10, 7, 5));
    expect(floats()).toEqual([]);
    days.setOpening(d, 30_000, cashier, at(10, 15));
    expect(floats()).toEqual([
      { id: expect.any(Number), at: at(10, 15), what: "float", tabId: null, label: null, kind: null, by: "ကိုကို", amount: 30_000, detail: "50,000 → 30,000" },
    ]);
    expect(days.summary(d, D10).day?.openingCash).toBe(30_000);
  });

  it("is logged the first time too when it isn't what was counted at closing", () => {
    days.closeDay(d, shop.dayStart(at(10, 22)), 80_000, null, cashier, at(10, 22));
    expect(days.today(d, at(11, 6)).lastCount).toBe(80_000);
    days.setOpening(d, 80_000, cashier, at(11, 6));
    expect(floats(D10 + days.DAY)).toEqual([]);
    days.closeDay(d, shop.dayStart(at(11, 22)), 90_000, null, cashier, at(11, 22));
    // closed on the 12th, the count from the 11th still stands
    days.setOpening(d, 60_000, cashier, at(13, 6));
    const log = floats(D10 + 3 * days.DAY);
    expect(log).toHaveLength(1);
    expect(log[0].amount).toBe(60_000);
    expect(log[0].detail).toContain("90,000 → 60,000");
  });

  it("doesn't compare with an old count when a day since was never counted", () => {
    days.closeDay(d, shop.dayStart(at(10, 22)), 80_000, null, cashier, at(10, 22));
    sale("ပလာတာ", 1, cash, at(11, 9));
    expect(days.lastCount(d, D10 + 2 * days.DAY)).toBeNull();
    days.setOpening(d, 10_000, cashier, at(12, 6));
    days.setOpening(d, 10_000, cashier, at(13, 6));
    expect(floats(D10 + 2 * days.DAY)).toEqual([]);
    expect(days.lastCount(d, D10 + 3 * days.DAY)).toBeNull();
  });
});

describe("the owner's log", () => {
  it("has cancels the till accepted and tables closed at 0, but not in the taken off sum", () => {
    const tab = shop.openTable(d, 6, waiter, at(10, 8));
    shop.sendRound(d, tab, waiter, [{ id: "c1", itemId: item("ပလာတာ").id, qty: 2, optionIds: [] }], at(10, 8));
    shop.decideCancel(d, shop.askCancel(d, "c1", 2, waiter, at(10, 9)), true, cashier, at(10, 9, 1));
    shop.closeTab(d, tab, { methodId: null, expect: 0 }, cashier, at(10, 9, 5));
    days.setOpening(d, 1000, cashier, at(10, 10));
    days.setOpening(d, 2000, cashier, at(10, 11));
    const log = days.billLog(d, D10, D10 + days.DAY);
    expect(log.map((e) => [e.what, e.label])).toEqual([["cancelled", "6"], ["empty", "6"], ["float", null]]);
    expect(days.logTotals(log)).toEqual({ n: 3, offN: 0, offSum: 0 });
  });
});

describe("csv", () => {
  it("starts with a bom and guards formula cells", () => {
    const s = sale("ပလာတာ", 1, cash, at(10, 9));
    d.prepare("update staff set name = ? where id = ?").run("=cmd|' /C calc'!A0", cashier);
    d.prepare("update tabs set pay_method = ? where id = ?").run('a,"b"', s.tab);
    const out = days.csv(d, D10, D10 + days.DAY);
    expect(out.startsWith("﻿")).toBe(true);
    const rows = out.trim().split("\r\n");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toContain("'=cmd|' /C calc'!A0");
    expect(rows[1]).toContain('"a,""b"""');
    expect(rows[1].startsWith("2026-12-10,09:00,")).toBe(true);
    expect(days.csvName(D10, D10 + 2 * days.DAY)).toBe("yoeyar-2026-12-10-2026-12-11.csv");
  });
});

describe("who did what", () => {
  it("counts what each one sold, made and carried, and how long it took", () => {
    const t = at(10, 9);
    const tab = shop.openTable(d, 1, waiter, t);
    const price = item("ပလာတာ").price;
    shop.sendRound(d, tab, waiter, [{ id: "a", itemId: item("ပလာတာ").id, qty: 2, optionIds: [] }], t);
    shop.sendRound(d, tab, cashier, [{ id: "b", itemId: item("ပလာတာ").id, qty: 1, optionIds: [] }], t);
    shop.markReady(d, "a", owner, t + 4 * 60_000);
    shop.markReady(d, "b", owner, t + 12 * 60_000);
    shop.markServed(d, "a", waiter, t + 5 * 60_000);
    shop.markServed(d, "b", waiter, t + 13 * 60_000);
    shop.closeTab(d, tab, { methodId: cash, expect: 3 * price }, cashier, t + 30 * 60_000);

    const s = days.staffStats(d, D10, D10 + days.DAY);
    const who = (id: number) => s.people.find((p) => p.id === id)!;
    expect(who(waiter)).toMatchObject({ tabs: 1, qty: 2, money: 2 * price, served: 3, carry: 60_000, made: 0, make: null });
    expect(who(waiter).days).toEqual([{ start: D10, qty: 2, money: 2 * price, served: 3, made: 0 }]);
    expect(who(owner)).toMatchObject({ made: 3, late: 1, qty: 0 });
    // everybody's sales add up to the bills
    expect(s.people.reduce((n, p) => n + p.money, 0)).toBe(days.range(d, D10, D10 + days.DAY, t).total);
    expect(s.dishes).toMatchObject([{ name: "ပလာတာ", qty: 3, money: 3 * price }]);
    expect(s.sat).toBe(30 * 60_000);
  });

  it("keeps the sale with who took it, and doesn't count what was cancelled before it was made", () => {
    const t = at(10, 9);
    const tab = shop.openTable(d, 1, waiter, t);
    const it = item("ပလာတာ").id;
    shop.sendRound(d, tab, waiter, [{ id: "a", itemId: it, qty: 1, optionIds: [] }, { id: "b", itemId: it, qty: 3, optionIds: [] }], t);
    shop.decideCancel(d, shop.askChange(d, "a", 1, { id: "x", itemId: it, qty: 1, optionIds: [], note: "မကြွပ်နဲ့" }, cashier, t), true, owner, t);
    shop.decideCancel(d, shop.askCancel(d, "b", 2, waiter, t), true, owner, t);
    const ids = (d.prepare("select id from lines where status = 'queued'").all() as { id: string }[]).map((l) => l.id);
    shop.markReadyMany(d, ids, owner, t + 60_000);
    for (const id of ids) shop.markServed(d, id, waiter, t + 120_000);
    shop.closeTab(d, tab, { methodId: cash, expect: shop.billTotal(d, tab) }, cashier, t + 180_000);

    const { people } = days.staffStats(d, D10, D10 + days.DAY);
    expect(people.map((p) => [p.id, p.qty, p.served, p.made, p.cancelled])).toEqual([[waiter, 2, 2, 0, 1], [owner, 0, 0, 2, 0]]);
  });

  it("is empty on a day nothing happened", () => {
    expect(days.staffStats(d, D10, D10 + days.DAY)).toMatchObject({ people: [], dishes: [], sat: null, perBill: 0 });
  });
});
