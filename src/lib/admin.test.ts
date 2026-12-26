import { describe, it, expect, beforeEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { backupNow } from "./backup";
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

describe("ways to pay", () => {
  it("renames and hides separately, and always keeps one", () => {
    const ids = admin.view(d).methods.map((m) => m.id);
    admin.savePayMethod(d, { id: ids[1], name: "KPay" });
    admin.savePayMethod(d, { id: ids[1], active: false });
    expect(admin.view(d).methods[1]).toMatchObject({ name: "KPay", active: false });
    for (const id of ids.slice(0, -1)) admin.savePayMethod(d, { id, active: false });
    expect(() => admin.savePayMethod(d, { id: ids.at(-1)!, active: false })).toThrow("one way to pay");
    expect(() => admin.savePayMethod(d, { id: 999, active: true })).toThrow("no such");
  });
});

const errorOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e as shop.ShopError;
  }
  throw new Error("did not throw");
};

describe("input checks", () => {
  it("points at the field that is wrong", () => {
    const t = tea();
    expect(errorOf(() => admin.saveItem(d, { ...t, name: "  " }))).toMatchObject({ code: "no_name", extra: { field: "name" } });
    expect(errorOf(() => admin.saveItem(d, { ...t, name: "က".repeat(81) })).code).toBe("too_long");
    expect(errorOf(() => admin.saveItem(d, { ...t, price: 1.5 }))).toMatchObject({ code: "bad_price", extra: { field: "price" } });
    const groups = t.groups.map((g, i) => (i === 0 ? { ...g, options: g.options.map((o, k) => (k === 2 ? { ...o, price: 1.5 } : o)) } : g));
    expect(errorOf(() => admin.saveItem(d, { ...t, groups })).extra).toEqual({ field: "option:0:2" });
  });

  it("refuses ids from another item and too many groups", () => {
    const [a, b] = admin.view(d).items.filter((i) => i.groups.length > 0);
    expect(errorOf(() => admin.saveItem(d, { ...a, groups: [b.groups[0]] })).code).toBe("bad_id");
    const g = { ...a.groups[0], options: [{ ...a.groups[0].options[0], id: b.groups[0].options[0].id }] };
    expect(errorOf(() => admin.saveItem(d, { ...a, groups: [g] })).code).toBe("bad_id");
    const many = Array.from({ length: 13 }, (_, i) => ({ name: `g${i}`, multi: false, options: [{ name: "x", price: 0, isDefault: false }] }));
    expect(errorOf(() => admin.saveItem(d, { ...a, groups: many })).code).toBe("too_many");
  });

  it("only takes food or drink", () => {
    expect(errorOf(() => admin.saveCategory(d, { name: "x", station: "bar" as shop.Station })).code).toBe("bad_station");
    expect(errorOf(() => admin.addNote(d, "bar" as shop.Station, "hi")).code).toBe("bad_station");
  });

  it("rolls back a half-valid item", () => {
    const before = JSON.stringify(admin.view(d).items);
    const t = tea();
    const bad = { ...t, price: 900, groups: [...t.groups, { name: "", multi: false, options: [{ name: "a", price: 0, isDefault: false }] }] };
    expect(() => admin.saveItem(d, bad)).toThrow();
    expect(JSON.stringify(admin.view(d).items)).toBe(before);
  });

  it("allows the same name twice", () => {
    const t = tea();
    const { id, ...rest } = t;
    expect(id).toBeGreaterThan(0);
    admin.saveItem(d, { ...rest, groups: [] });
    expect(admin.view(d).items.filter((i) => i.name === t.name)).toHaveLength(2);
  });
});

describe("quick edits", () => {
  it("changes price and visibility without touching choices", () => {
    const t = tea();
    admin.patchItem(d, t.id, { price: 1100 });
    admin.patchItem(d, t.id, { active: false });
    expect(tea()).toMatchObject({ price: 1100, active: false, groups: t.groups });
    expect(errorOf(() => admin.patchItem(d, t.id, { price: -5 })).code).toBe("bad_price");
    expect(errorOf(() => admin.patchItem(d, 9999, { price: 5 })).code).toBe("no_item");
  });

  it("moves categories up and down", () => {
    const names = () => admin.view(d).categories.map((c) => c.name);
    const before = names();
    const second = admin.view(d).categories[1];
    admin.moveCategory(d, second.id, -1);
    expect(names().slice(0, 2)).toEqual([before[1], before[0]]);
    admin.moveCategory(d, second.id, -1);
    expect(names()[0]).toBe(before[1]);
    admin.moveCategory(d, second.id, 1);
    expect(names()).toEqual(before);
  });

  it("moves an item past hidden neighbours", () => {
    const cat = tea().categoryId;
    const ids = () => admin.view(d).items.filter((i) => i.categoryId === cat && i.active).map((i) => i.id);
    const all = admin.view(d).items.filter((i) => i.categoryId === cat);
    admin.patchItem(d, all[1].id, { active: false });
    const before = ids();
    admin.moveItem(d, before[1], -1);
    expect(ids()).toEqual([before[1], before[0], ...before.slice(2)]);
    admin.moveItem(d, before[1], -1);
    expect(ids()[0]).toBe(before[1]);
  });

  it("puts an item at the end when it changes category", () => {
    const t = tea();
    const to = admin.view(d).categories.find((c) => c.id !== t.categoryId)!.id;
    admin.saveItem(d, { ...t, categoryId: to });
    expect(admin.view(d).items.filter((i) => i.categoryId === to).at(-1)!.id).toBe(t.id);
  });

  it("copies a group onto other items once", () => {
    const t = tea();
    const plain = admin.view(d).items.find((i) => i.groups.length === 0)!;
    const group = { ...t.groups[0], id: undefined, options: t.groups[0].options.map((o) => ({ ...o, id: undefined })) };
    expect(admin.addGroupTo(d, group, [plain.id, t.id])).toEqual({ added: 1, skipped: 1 });
    const copy = admin.view(d).items.find((i) => i.id === plain.id)!.groups[0];
    expect(copy.name).toBe(group.name);
    expect(copy.id).not.toBe(t.groups[0].id);
    expect(copy.options.map((o) => o.id)).not.toContain(t.groups[0].options[0].id);
    expect(copy.options.map((o) => o.name)).toEqual(group.options.map((o) => o.name));
    expect(admin.addGroupTo(d, group, [plain.id])).toEqual({ added: 0, skipped: 1 });
  });
});

describe("deleting", () => {
  const order = (itemId: number) => {
    const tab = shop.openTable(d, 1, 3);
    const it = admin.view(d).items.find((i) => i.id === itemId)!;
    const optionIds = it.groups.filter((g) => !g.multi).map((g) => g.options[0].id!);
    shop.sendRound(d, tab, 3, [{ id: "l1", itemId, qty: 1, optionIds }]);
  };
  const count = (table: string) => (d.prepare(`select count(*) n from ${table}`).get() as { n: number }).n;

  it("takes the choices along and leaves the other items alone", () => {
    const t = tea();
    const mine = t.groups.flatMap((g) => g.options).length;
    const was = { groups: count("option_groups"), options: count("options"), items: count("items") };
    d.prepare("insert into quick_notes (item_id, text) values (?, 'x')").run(t.id);
    admin.deleteItem(d, t.id);
    expect(count("items")).toBe(was.items - 1);
    expect(count("option_groups")).toBe(was.groups - t.groups.length);
    expect(count("options")).toBe(was.options - mine);
    expect(errorOf(() => admin.deleteItem(d, t.id)).code).toBe("no_item");
  });

  it("refuses an item that was ordered, even when the order was cancelled", () => {
    const t = tea();
    order(t.id);
    d.prepare("update lines set status = 'cancelled'").run();
    expect(admin.view(d).items.find((i) => i.id === t.id)!.ordered).toBe(true);
    expect(errorOf(() => admin.deleteItem(d, t.id)).code).toBe("item_ordered");
    expect(tea()).toMatchObject({ id: t.id, groups: t.groups });
  });

  it("never gives a deleted id to something new", () => {
    const t = tea();
    const add = () => admin.saveItem(d, { ...t, id: undefined, groups: t.groups.map((g) => ({ ...g, id: undefined, options: g.options.map((o) => ({ ...o, id: undefined })) })) });
    const ids = (id: number) => admin.view(d).items.find((i) => i.id === id)!.groups.flatMap((g) => g.options.map((o) => o.id!));
    const first = add();
    const firstOptions = ids(first);
    admin.deleteItem(d, first);
    const second = add();
    expect(second).toBeGreaterThan(first);
    expect(Math.min(...ids(second))).toBeGreaterThan(Math.max(...firstOptions));
    // same for one choice swapped for another
    const it = admin.view(d).items.find((i) => i.id === second)!;
    const g = it.groups.at(-1)!;
    const gone = g.options.at(-1)!.id!;
    admin.saveItem(d, { ...it, groups: [...it.groups.slice(0, -1), { ...g, options: g.options.slice(0, -1) }] });
    const now = admin.view(d).items.find((i) => i.id === second)!;
    const last = now.groups.at(-1)!;
    admin.saveItem(d, { ...now, groups: [...now.groups.slice(0, -1), { ...last, options: [...last.options, { name: "new", price: 0, isDefault: false }] }] });
    expect(Math.max(...ids(second))).toBeGreaterThan(gone);
  });

  it("deletes a category with its items, hidden ones too", () => {
    const t = tea();
    admin.patchItem(d, t.id, { active: false });
    const inside = admin.view(d).items.filter((i) => i.categoryId === t.categoryId).length;
    expect(admin.deleteCategory(d, t.categoryId)).toBe(inside);
    const v = admin.view(d);
    expect(v.categories.some((c) => c.id === t.categoryId)).toBe(false);
    expect(v.items.some((i) => i.categoryId === t.categoryId)).toBe(false);
  });

  it("keeps the whole category when one item in it was ordered", () => {
    const t = tea();
    order(t.id);
    const was = admin.view(d).items.length;
    expect(errorOf(() => admin.deleteCategory(d, t.categoryId))).toMatchObject({ code: "category_ordered", extra: { count: 1 } });
    expect(admin.view(d).items).toHaveLength(was);
  });

  it("clears the menu after a backup and touches nothing else", () => {
    const was = admin.view(d);
    const top = Math.max(...was.items.map((i) => i.id));
    let itemsAtBackup = 0;
    admin.clearMenu(d, () => (itemsAtBackup = count("items")));
    expect(itemsAtBackup).toBe(was.items.length);
    expect([count("items"), count("option_groups"), count("options")]).toEqual([0, 0, 0]);
    expect(admin.view(d)).toEqual({ ...was, items: [], categories: [] });
    const categoryId = admin.saveCategory(d, { name: "new", station: "food" });
    expect(admin.saveItem(d, { categoryId, name: "a", price: 1, parcelExtra: 0, popular: false, active: true, station: null, pieces: 0, groups: [] })).toBeGreaterThan(top);
  });

  it("leaves a real copy with the old menu in it", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yy-clear-"));
    const file = openDb(path.join(dir, "shop.db"));
    seed(file);
    const was = admin.view(file).items.length;
    let name = "";
    admin.clearMenu(file, () => (name = backupNow(file, { local: path.join(dir, "backups") }).name));
    expect(admin.view(file).items).toHaveLength(0);
    file.close();
    const copy = openDb(path.join(dir, "backups", name));
    expect(admin.view(copy).items).toHaveLength(was);
    copy.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("clears nothing when the backup fails", () => {
    const was = admin.view(d);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const full = () => {
      throw new Error("disk full");
    };
    expect(errorOf(() => admin.clearMenu(d, full)).code).toBe("backup_failed");
    quiet.mockRestore();
    expect(admin.view(d)).toEqual(was);
  });

  it("won't clear once anything was ordered, and doesn't bother with a backup", () => {
    order(tea().id);
    const was = admin.view(d);
    let backups = 0;
    expect(errorOf(() => admin.clearMenu(d, () => backups++)).code).toBe("has_orders");
    expect(backups).toBe(0);
    expect(admin.view(d)).toEqual(was);
    expect(was.anyOrders).toBe(true);
  });
});

describe("staff rules", () => {
  it("won't let you deactivate yourself", () => {
    const owner = admin.view(d).staff.find((s) => s.role === "owner")!;
    const other = admin.saveStaff(d, { name: "second", role: "owner", active: true, canClose: true, pin: "4321" });
    expect(errorOf(() => admin.saveStaff(d, { ...owner, active: false }, owner.id)).code).toBe("self");
    admin.saveStaff(d, { ...owner, active: false }, other);
    expect(errorOf(() => admin.saveStaff(d, { name: "second", id: other, role: "owner", active: false, canClose: true }, owner.id)).code).toBe("last_owner");
  });

  it("keeps the pin readable and changes it only when given", () => {
    const id = admin.saveStaff(d, { name: "new girl", role: "waiter", active: true, canClose: false, pin: "2468" });
    expect(admin.view(d).staff.find((s) => s.id === id)!.pin).toBe("2468");
    admin.saveStaff(d, { id, name: "new girl", role: "waiter", active: true, canClose: true });
    expect(admin.view(d).staff.find((s) => s.id === id)).toMatchObject({ pin: "2468", canClose: true });
    expect(errorOf(() => admin.saveStaff(d, { name: "x", role: "boss" as never, active: true, canClose: false, pin: "1111" })).code).toBe("bad_role");
  });
});

describe("tables count", () => {
  it("grows and shrinks to a number", () => {
    admin.setTables(d, 25);
    expect(admin.view(d).tables.map((t) => t.label).at(-1)).toBe("25");
    admin.setTables(d, 12);
    expect(admin.view(d).tables).toHaveLength(12);
    admin.setTables(d, 14);
    expect(admin.view(d).tables.map((t) => t.label).slice(-3)).toEqual(["12", "13", "14"]);
  });

  it("refuses to shrink past a busy table and changes nothing", () => {
    const tables = admin.view(d).tables;
    shop.openTable(d, tables[tables.length - 2].id, 3);
    const e = errorOf(() => admin.setTables(d, tables.length - 3));
    expect(e).toMatchObject({ code: "table_busy", extra: { labels: [tables[tables.length - 2].label] } });
    expect(admin.view(d).tables).toHaveLength(tables.length);
    admin.setTables(d, tables.length - 1);
    expect(admin.view(d).tables).toHaveLength(tables.length - 1);
  });

  it("checks the number", () => {
    for (const n of [0, -1, 2.5, 500]) expect(errorOf(() => admin.setTables(d, n)).code).toBe("bad_count");
  });
});

describe("ways to pay order", () => {
  it("adds as cash or app and reorders", () => {
    const first = admin.view(d).methods;
    const id = admin.savePayMethod(d, { name: "Wave", cash: false });
    const cash = admin.savePayMethod(d, { name: "Dollar", cash: true });
    const added = admin.view(d).methods;
    expect(added.find((m) => m.id === id)!.cash).toBe(false);
    expect(added.find((m) => m.id === cash)!.cash).toBe(true);
    admin.movePayMethod(d, id, -1);
    expect(admin.view(d).methods.map((m) => m.id).slice(-3)).toEqual([id, first.at(-1)!.id, cash]);
    admin.movePayMethod(d, id, -1);
    admin.movePayMethod(d, first[0].id, -1);
    expect(admin.view(d).methods[0].id).toBe(first[0].id);
  });
});
