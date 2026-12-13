import { tx, type DB } from "./db";
import { ShopError, type Station } from "./shop";
import type { Role } from "./auth";

type Row = Record<string, unknown>;
type Arg = string | number | null;
const one = (d: DB, sql: string, ...args: Arg[]) => d.prepare(sql).get(...args) as Row | undefined;
const all = (d: DB, sql: string, ...args: Arg[]) => d.prepare(sql).all(...args) as Row[];
const run = (d: DB, sql: string, ...args: Arg[]) => d.prepare(sql).run(...args);
const nextSort = (d: DB, table: string, where = "1", ...args: Arg[]) =>
  ((one(d, `select max(sort) s from ${table} where ${where}`, ...args)!.s as number | null) ?? 0) + 1;

export type EditOption = { id?: number; name: string; price: number; isDefault: boolean };
export type EditGroup = { id?: number; name: string; multi: boolean; options: EditOption[] };
export type EditItem = {
  id?: number;
  categoryId: number;
  name: string;
  price: number;
  parcelExtra: number;
  popular: boolean;
  active: boolean;
  groups: EditGroup[];
};
export type EditStaff = { id?: number; name: string; role: Role; active: boolean; canClose: boolean; pin?: string };

export type AdminView = {
  categories: { id: number; name: string; station: Station }[];
  items: (EditItem & { id: number })[];
  notes: { id: number; station: Station; text: string }[];
  staff: { id: number; name: string; role: Role; active: boolean; canClose: boolean; pin: string }[];
  tables: { id: number; label: string; busy: boolean }[];
};

export function view(d: DB): AdminView {
  const groups = all(d, "select id, item_id, name, multi from option_groups order by sort, id");
  const options = all(d, "select id, group_id, name, price, is_default from options order by sort, id");
  return {
    categories: all(d, "select id, name, station from categories order by sort, id").map((r) => ({
      id: r.id as number,
      name: r.name as string,
      station: r.station as Station,
    })),
    // inactive items stay listed so the owner can bring them back
    items: all(d, "select * from items order by sort, id").map((r) => ({
      id: r.id as number,
      categoryId: r.category_id as number,
      name: r.name as string,
      price: r.price as number,
      parcelExtra: r.parcel_extra as number,
      popular: !!r.popular,
      active: !!r.active,
      groups: groups
        .filter((g) => g.item_id === r.id)
        .map((g) => ({
          id: g.id as number,
          name: g.name as string,
          multi: !!g.multi,
          options: options
            .filter((o) => o.group_id === g.id)
            .map((o) => ({ id: o.id as number, name: o.name as string, price: o.price as number, isDefault: !!o.is_default })),
        })),
    })),
    notes: all(d, "select id, station, text from quick_notes where item_id is null order by sort, id").map((r) => ({
      id: r.id as number,
      station: r.station as Station,
      text: r.text as string,
    })),
    staff: all(d, "select id, name, role, active, can_close, pin from staff order by active desc, role, name").map((r) => ({
      id: r.id as number,
      name: r.name as string,
      role: r.role as Role,
      active: !!r.active,
      canClose: r.role === "owner" || !!r.can_close,
      pin: r.pin as string,
    })),
    tables: all(
      d,
      `select t.id, t.label, exists(select 1 from tabs b where b.table_id = t.id and b.status = 'open') busy
       from tables t where t.kind = 'table' and t.active = 1 order by t.sort, t.id`,
    ).map((r) => ({ id: r.id as number, label: r.label as string, busy: !!r.busy })),
  };
}

const clean = (s: string) => s.trim().replace(/\s+/g, " ");

function needName(s: string) {
  const n = clean(s);
  if (!n) throw new ShopError("no_name", "name is empty");
  return n;
}

function needPrice(n: number) {
  if (!Number.isInteger(n) || n < 0 || n > 10_000_000) throw new ShopError("bad_price", "bad price");
  return n;
}

export function saveCategory(d: DB, c: { id?: number; name: string; station: Station }) {
  const name = needName(c.name);
  const station = c.station === "drink" ? "drink" : "food";
  if (c.id) {
    run(d, "update categories set name = ?, station = ? where id = ?", name, station, c.id);
    return c.id;
  }
  return Number(run(d, "insert into categories (name, station, sort) values (?, ?, ?)", name, station, nextSort(d, "categories")).lastInsertRowid);
}

export function deleteCategory(d: DB, id: number) {
  if (one(d, "select 1 from items where category_id = ? limit 1", id)) throw new ShopError("not_empty", "category still has items");
  run(d, "delete from categories where id = ?", id);
}

// options are updated in place, not wiped and re-added, because a waiter's
// unsent draft points at option ids and would stop matching
export function saveItem(d: DB, it: EditItem) {
  return tx(d, () => {
    const name = needName(it.name);
    const price = needPrice(it.price);
    const parcel = needPrice(it.parcelExtra ?? 0);
    if (!one(d, "select 1 from categories where id = ?", it.categoryId)) throw new ShopError("no_category", "category not found");
    for (const g of it.groups) {
      needName(g.name);
      if (!g.options.length) throw new ShopError("empty_group", "group has no options");
      for (const o of g.options) {
        needName(o.name);
        needPrice(o.price);
      }
      if (!g.multi && g.options.filter((o) => o.isDefault).length > 1) throw new ShopError("two_defaults", "only one default");
    }

    let id = it.id;
    if (id) {
      run(d, "update items set category_id = ?, name = ?, price = ?, parcel_extra = ?, popular = ?, active = ? where id = ?",
        it.categoryId, name, price, parcel, it.popular ? 1 : 0, it.active ? 1 : 0, id);
    } else {
      id = Number(
        run(d, "insert into items (category_id, name, price, parcel_extra, popular, active, sort) values (?, ?, ?, ?, ?, ?, ?)",
          it.categoryId, name, price, parcel, it.popular ? 1 : 0, it.active ? 1 : 0, nextSort(d, "items", "category_id = ?", it.categoryId)).lastInsertRowid,
      );
    }

    const keepGroups: number[] = [];
    it.groups.forEach((g, gi) => {
      let gid = g.id && one(d, "select 1 from option_groups where id = ? and item_id = ?", g.id, id!) ? g.id : undefined;
      if (gid) run(d, "update option_groups set name = ?, multi = ?, sort = ? where id = ?", clean(g.name), g.multi ? 1 : 0, gi, gid);
      else gid = Number(run(d, "insert into option_groups (item_id, name, multi, sort) values (?, ?, ?, ?)", id!, clean(g.name), g.multi ? 1 : 0, gi).lastInsertRowid);
      keepGroups.push(gid);

      const keepOpts: number[] = [];
      g.options.forEach((o, oi) => {
        let oid = o.id && one(d, "select 1 from options where id = ? and group_id = ?", o.id, gid!) ? o.id : undefined;
        if (oid) run(d, "update options set name = ?, price = ?, is_default = ?, sort = ? where id = ?", clean(o.name), o.price, o.isDefault ? 1 : 0, oi, oid);
        else oid = Number(run(d, "insert into options (group_id, name, price, is_default, sort) values (?, ?, ?, ?, ?)", gid!, clean(o.name), o.price, o.isDefault ? 1 : 0, oi).lastInsertRowid);
        keepOpts.push(oid);
      });
      run(d, `delete from options where group_id = ? and id not in (${keepOpts.join(",")})`, gid);
    });
    const gone = all(d, `select id from option_groups where item_id = ? and id not in (${keepGroups.join(",") || "0"})`, id);
    for (const g of gone) run(d, "delete from options where group_id = ?", g.id as number);
    run(d, `delete from option_groups where item_id = ? and id not in (${keepGroups.join(",") || "0"})`, id);
    return id;
  });
}

// items that were ever ordered are kept (old orders point at them), so "removing" means hiding
export function moveItem(d: DB, id: number, dir: -1 | 1) {
  return tx(d, () => {
    const it = one(d, "select category_id from items where id = ?", id);
    if (!it) throw new ShopError("no_item", "item not found");
    const ids = all(d, "select id from items where category_id = ? order by sort, id", it.category_id as number).map((r) => r.id as number);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    ids.forEach((x, k) => run(d, "update items set sort = ? where id = ?", k, x));
  });
}

export function addNote(d: DB, station: Station, text: string) {
  const t = needName(text);
  run(d, "insert into quick_notes (station, text, sort) values (?, ?, ?)", station, t, nextSort(d, "quick_notes", "station = ?", station));
}

export function deleteNote(d: DB, id: number) {
  run(d, "delete from quick_notes where id = ? and item_id is null", id);
}

const roles: Role[] = ["waiter", "food", "drink", "cashier", "owner"];

export function saveStaff(d: DB, s: EditStaff) {
  return tx(d, () => {
    const name = needName(s.name);
    if (!roles.includes(s.role)) throw new ShopError("bad_role", "bad role");
    if (s.pin !== undefined && !/^\d{4}$/.test(s.pin)) throw new ShopError("bad_pin", "pin must be 4 digits");
    if (s.id) {
      run(d, "update staff set name = ?, role = ?, active = ?, can_close = ? where id = ?", name, s.role, s.active ? 1 : 0, s.canClose ? 1 : 0, s.id);
      if (s.pin) run(d, "update staff set pin = ? where id = ?", s.pin, s.id);
    } else {
      if (!s.pin) throw new ShopError("bad_pin", "new staff needs a pin");
      s.id = Number(run(d, "insert into staff (name, pin, role, active, can_close) values (?, ?, ?, ?, ?)", name, s.pin, s.role, s.active ? 1 : 0, s.canClose ? 1 : 0).lastInsertRowid);
    }
    // never lock everyone out of this screen
    if (!one(d, "select 1 from staff where role = 'owner' and active = 1")) throw new ShopError("last_owner", "need one owner");
    return s.id;
  });
}

export function addTable(d: DB) {
  const n = (one(d, "select count(*) n from tables where kind = 'table' and active = 1")!.n as number) + 1;
  // reuse a hidden table with the same number so its old orders still line up
  const old = one(d, "select id from tables where kind = 'table' and label = ? and active = 0", String(n));
  if (old) run(d, "update tables set active = 1 where id = ?", old.id as number);
  else run(d, "insert into tables (label, kind, sort) values (?, 'table', ?)", String(n), n);
}

// only the last table can go, so numbers stay 1..n with no gaps
export function removeTable(d: DB) {
  return tx(d, () => {
    const last = one(d, "select id from tables where kind = 'table' and active = 1 order by cast(label as integer) desc limit 1");
    if (!last) return;
    if (one(d, "select 1 from tabs where table_id = ? and status = 'open'", last.id as number)) throw new ShopError("table_busy", "table in use");
    run(d, "update tables set active = 0 where id = ?", last.id as number);
  });
}
