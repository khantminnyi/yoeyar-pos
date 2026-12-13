import { describe, it, expect, beforeEach } from "vitest";
import { openDb, type DB } from "./db";
import { seed } from "./seed";
import * as admin from "./admin";
import * as shop from "./shop";

let d: DB;

beforeEach(() => {
  d = openDb(":memory:");
  seed(d);
});

const tea = () => admin.view(d).items.find((i) => i.name === "လက်ဖက်ရည်")!;

describe("menu editor", () => {
  it("keeps option ids when an item is saved again", () => {
    const before = tea();
    const ids = before.groups.flatMap((g) => g.options.map((o) => o.id));
    admin.saveItem(d, { ...before, price: before.price + 100 });
    const after = tea();
    expect(after.price).toBe(before.price + 100);
    expect(after.groups.flatMap((g) => g.options.map((o) => o.id))).toEqual(ids);
  });

  it("adds and drops options and groups", () => {
    const t = tea();
    const [first, ...rest] = t.groups;
    admin.saveItem(d, {
      ...t,
      groups: [{ ...first, options: [...first.options.slice(0, 2), { name: "ပုံမှန်ထက်ချို", price: 0, isDefault: false }] }],
    });
    const after = tea();
    expect(after.groups).toHaveLength(1);
    expect(after.groups[0].options.map((o) => o.name)).toEqual([first.options[0].name, first.options[1].name, "ပုံမှန်ထက်ချို"]);
    expect(rest.length).toBeGreaterThan(0);
  });

  it("refuses a single-pick group with two defaults", () => {
    const t = tea();
    const g = { ...t.groups[0], options: t.groups[0].options.map((o) => ({ ...o, isDefault: true })) };
    expect(() => admin.saveItem(d, { ...t, groups: [g] })).toThrow("only one default");
  });

  it("hidden items drop off the waiter menu", () => {
    admin.saveItem(d, { ...tea(), active: false });
    const names = d.prepare("select name from items where active = 1").all().map((r) => (r as { name: string }).name);
    expect(names).not.toContain("လက်ဖက်ရည်");
  });
});

describe("staff and tables", () => {
  it("won't leave the shop without an owner", () => {
    const owner = admin.view(d).staff.find((s) => s.role === "owner")!;
    expect(() => admin.saveStaff(d, { ...owner, active: false })).toThrow("need one owner");
  });

  it("only takes 4 digit pins", () => {
    expect(() => admin.saveStaff(d, { name: "test", role: "waiter", active: true, canClose: false, pin: "12" })).toThrow("4 digits");
  });

  it("won't remove the last table while it's in use", () => {
    const last = admin.view(d).tables.at(-1)!;
    shop.openTable(d, last.id, 3);
    expect(() => admin.removeTable(d)).toThrow("in use");
    admin.addTable(d);
    expect(admin.view(d).tables).toHaveLength(21);
  });
});
