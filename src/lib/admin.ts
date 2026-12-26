import { tx, type DB } from "./db";
import { ShopError, type Goes, type Station } from "./shop";
import type { Role } from "./auth";

type Row = Record<string, unknown>;
type Arg = string | number | null;
const one = (d: DB, sql: string, ...args: Arg[]) => d.prepare(sql).get(...args) as Row | undefined;
const all = (d: DB, sql: string, ...args: Arg[]) => d.prepare(sql).all(...args) as Row[];
const run = (d: DB, sql: string, ...args: Arg[]) => d.prepare(sql).run(...args);
const nextSort = (d: DB, table: string, where = "1", ...args: Arg[]) =>
  ((one(d, `select max(sort) s from ${table} where ${where}`, ...args)!.s as number | null) ?? 0) + 1;

// sqlite hands a deleted top id out again. a tablet can still hold an unsent order with the old id,
// and that order would turn into a different dish, so the highest one ever used is kept
type MenuTable = "items" | "option_groups" | "options";
const menuTables: MenuTable[] = ["items", "option_groups", "options"];
const topId = (d: DB, table: MenuTable) =>
  Math.max(
    Number(one(d, "select value from settings where key = ?", `last_id:${table}`)?.value ?? 0),
    (one(d, `select max(id) m from ${table}`)!.m as number | null) ?? 0,
  );
const keepTopIds = (d: DB) => {
  for (const t of menuTables)
    run(d, "insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value", `last_id:${t}`, String(topId(d, t)));
};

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
  // null follows the category
  station: Goes | null;
  // pieces in a serving when only the used ones are paid for, 0 = normal
  pieces: number;
  groups: EditGroup[];
};
export type EditStaff = { id?: number; name: string; role: Role; active: boolean; canClose: boolean; pin?: string; tableIds?: number[] };

export type AdminView = {
  categories: { id: number; name: string; station: Goes }[];
  // ordered = it is on a bill somewhere, so it can be hidden but not deleted
  items: (EditItem & { id: number; ordered: boolean })[];
  notes: { id: number; station: Station; text: string }[];
  staff: { id: number; name: string; role: Role; active: boolean; canClose: boolean; pin: string; tableIds: number[] }[];
  tables: { id: number; label: string; busy: boolean }[];
  methods: { id: number; name: string; cash: boolean; active: boolean }[];
  anyOrders: boolean;
  meId: number;
};

export function view(d: DB, meId = 0): AdminView {
  const groups = all(d, "select id, item_id, name, multi from option_groups order by sort, id");
  const options = all(d, "select id, group_id, name, price, is_default from options order by sort, id");
  const tablesOf = all(d, "select x.staff_id, x.table_id from staff_tables x join tables t on t.id = x.table_id and t.active = 1 order by t.sort, t.id");
  const ordered = new Set(all(d, "select id from items i where exists (select 1 from lines where item_id = i.id)").map((r) => r.id));
  return {
    categories: all(d, "select id, name, case when self = 1 then 'self' else station end station from categories order by sort, id").map((r) => ({
      id: r.id as number,
      name: r.name as string,
      station: r.station as Goes,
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
      station: (r.station as Goes) ?? null,
      pieces: r.pieces as number,
      ordered: ordered.has(r.id as number),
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
      tableIds: tablesOf.filter((x) => x.staff_id === r.id).map((x) => x.table_id as number),
    })),
    tables: all(
      d,
      `select t.id, t.label, exists(select 1 from tabs b where b.table_id = t.id and b.status = 'open') busy
       from tables t where t.kind = 'table' and t.active = 1 order by t.sort, t.id`,
    ).map((r) => ({ id: r.id as number, label: r.label as string, busy: !!r.busy })),
    methods: all(d, "select id, name, cash, active from pay_methods order by sort, id").map((r) => ({
      id: r.id as number,
      name: r.name as string,
      cash: !!r.cash,
      active: !!r.active,
    })),
    anyOrders: !!one(d, "select 1 from lines limit 1"),
    meId,
  };
}


const LIMIT = { item: 80, name: 60, staff: 40, note: 40, pay: 30, groups: 12, options: 40, tables: 60, copyTo: 300 };

const clean = (s: string) => s.trim().replace(/\s+/g, " ");

// field tells the form which input to point at
function needName(s: unknown, max = LIMIT.name, field = "name") {
  const n = typeof s === "string" ? clean(s) : "";
  if (!n) throw new ShopError("no_name", "name is empty", { field });
  if ([...n].length > max) throw new ShopError("too_long", "name too long", { field, max });
  return n;
}

function needPrice(n: unknown, field = "price") {
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 10_000_000) throw new ShopError("bad_price", "bad price", { field });
  return n;
}

// a choice can take money off (no meat), just never more than the dish costs
function needAddon(n: unknown, field: string) {
  if (typeof n !== "number" || !Number.isInteger(n) || Math.abs(n) > 10_000_000) throw new ShopError("bad_price", "bad price", { field });
  return n;
}

const cheapest = (price: number, groups: { multi: boolean; options: { price: number }[] }[]) =>
  groups.reduce((s, g) => {
    const off = g.options.map((o) => o.price);
    return s + (g.multi ? off.filter((x) => x < 0).reduce((a, b) => a + b, 0) : off.length ? Math.min(...off) : 0);
  }, price);

function groupsOf(d: DB, itemId: number) {
  return all(d, "select id, multi from option_groups where item_id = ?", itemId).map((g) => ({
    multi: !!g.multi,
    options: all(d, "select price from options where group_id = ?", g.id as number).map((o) => ({ price: o.price as number })),
  }));
}

function needId(n: unknown) {
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1) throw new ShopError("bad_id", "bad id");
  return n;
}

function needDir(n: unknown) {
  if (n !== 1 && n !== -1) throw new ShopError("bad_input", "bad direction");
  return n;
}

function needStation(s: unknown): Station {
  if (s !== "food" && s !== "drink") throw new ShopError("bad_station", "bad station");
  return s;
}

function needGoes(s: unknown): Goes {
  return s === "self" ? s : needStation(s);
}

function needPieces(n: unknown, price: number) {
  if (n === undefined || n === 0) return 0;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 2 || n > 50) throw new ShopError("bad_pieces", "bad piece count", { field: "pieces" });
  // 1000 for 3 would put 333.33 on the bill
  if (price % n) throw new ShopError("uneven", "price doesn't split evenly", { field: "pieces" });
  return n;
}

// within is the part of ids that should look like one list (eg only the visible items), the rest keep their places
function reorder(d: DB, table: string, ids: number[], id: number, dir: -1 | 1, within = ids) {
  const i = within.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= within.length) return;
  const a = ids.indexOf(within[i]);
  const b = ids.indexOf(within[j]);
  [ids[a], ids[b]] = [ids[b], ids[a]];
  ids.forEach((x, k) => run(d, `update ${table} set sort = ? where id = ?`, k, x));
}

export function saveCategory(d: DB, c: { id?: number; name: string; station: Goes }) {
  return tx(d, () => {
    const name = needName(c.name, LIMIT.name);
    const goes = needGoes(c.station);
    const self = goes === "self" ? 1 : 0;
    if (c.id !== undefined) {
      needId(c.id);
      const had = one(d, "select station from categories where id = ?", c.id);
      if (!had) throw new ShopError("no_category", "category not found");
      // self keeps the counter it had, someone still has to say when it runs out
      run(d, "update categories set name = ?, station = ?, self = ? where id = ?", name, goes === "self" ? (had.station as string) : goes, self, c.id);
      return c.id;
    }
    return Number(run(d, "insert into categories (name, station, self, sort) values (?, ?, ?, ?)", name, goes === "self" ? "food" : goes, self, nextSort(d, "categories")).lastInsertRowid);
  });
}

// lines keep the choices as names and prices, not option ids, so item_id is the only thing a bill needs
function dropItem(d: DB, id: number) {
  run(d, "delete from options where group_id in (select id from option_groups where item_id = ?)", id);
  run(d, "delete from option_groups where item_id = ?", id);
  run(d, "delete from quick_notes where item_id = ?", id);
  run(d, "delete from items where id = ?", id);
}

export function deleteItem(d: DB, id: number) {
  needId(id);
  return tx(d, () => {
    if (!one(d, "select 1 from items where id = ?", id)) throw new ShopError("no_item", "item not found");
    if (one(d, "select 1 from lines where item_id = ? limit 1", id)) throw new ShopError("item_ordered", "item was ordered before");
    keepTopIds(d);
    dropItem(d, id);
  });
}

// takes its items along, hidden ones too, as long as none of them was ever ordered
export function deleteCategory(d: DB, id: number) {
  needId(id);
  return tx(d, () => {
    if (!one(d, "select 1 from categories where id = ?", id)) throw new ShopError("no_category", "category not found");
    const count = one(d, "select count(*) n from items where category_id = ? and id in (select item_id from lines)", id)!.n as number;
    if (count) throw new ShopError("category_ordered", "items in it were ordered before", { count });
    const ids = all(d, "select id from items where category_id = ?", id).map((r) => r.id as number);
    keepTopIds(d);
    for (const x of ids) dropItem(d, x);
    run(d, "delete from categories where id = ?", id);
    return ids.length;
  });
}

// for putting the real menu in on day one. staff, tables, remark buttons and pay methods stay
export function clearMenu(d: DB, backup: () => unknown) {
  const check = () => {
    if (one(d, "select 1 from lines limit 1")) throw new ShopError("has_orders", "there are orders already");
  };
  check();
  // can't go inside the transaction, sqlite won't copy a db that is in the middle of one
  try {
    backup();
  } catch (e) {
    console.error("backup before clearing the menu failed:", e);
    throw new ShopError("backup_failed", "backup failed, nothing cleared");
  }
  tx(d, () => {
    check();
    keepTopIds(d);
    for (const r of all(d, "select id from items")) dropItem(d, r.id as number);
    run(d, "delete from categories");
  });
}

export function moveCategory(d: DB, id: number, dir: -1 | 1) {
  needId(id);
  needDir(dir);
  return tx(d, () => {
    if (!one(d, "select 1 from categories where id = ?", id)) throw new ShopError("no_category", "category not found");
    reorder(d, "categories", all(d, "select id from categories order by sort, id").map((r) => r.id as number), id, dir);
  });
}

function checkGroup(g: EditGroup, gi: number) {
  if (!g || typeof g !== "object" || !Array.isArray(g.options)) throw new ShopError("bad_input", "bad group");
  needName(g.name, LIMIT.name, `group:${gi}`);
  if (!g.options.length) throw new ShopError("empty_group", "group has no options", { field: `group:${gi}` });
  if (g.options.length > LIMIT.options) throw new ShopError("too_many", "too many options", { field: `group:${gi}`, max: LIMIT.options });
  g.options.forEach((o, oi) => {
    if (!o || typeof o !== "object") throw new ShopError("bad_input", "bad option");
    needName(o.name, LIMIT.name, `option:${gi}:${oi}`);
    needAddon(o.price, `option:${gi}:${oi}`);
  });
  if (!g.multi && g.options.filter((o) => o.isDefault).length > 1) throw new ShopError("two_defaults", "only one default", { field: `group:${gi}` });
}

function insertGroup(d: DB, itemId: number, g: EditGroup, sort: number) {
  const gid = topId(d, "option_groups") + 1;
  run(d, "insert into option_groups (id, item_id, name, multi, sort) values (?, ?, ?, ?, ?)", gid, itemId, clean(g.name), g.multi ? 1 : 0, sort);
  g.options.forEach((o, oi) => insertOption(d, gid, o, oi));
  return gid;
}

function insertOption(d: DB, gid: number, o: EditOption, sort: number) {
  const id = topId(d, "options") + 1;
  run(d, "insert into options (id, group_id, name, price, is_default, sort) values (?, ?, ?, ?, ?, ?)", id, gid, clean(o.name), o.price, o.isDefault ? 1 : 0, sort);
  return id;
}

// options are updated in place, not wiped and re-added, because a waiter's
// unsent draft points at option ids and would stop matching
export function saveItem(d: DB, it: EditItem) {
  return tx(d, () => {
    if (!it || typeof it !== "object" || !Array.isArray(it.groups)) throw new ShopError("bad_input", "bad item");
    const name = needName(it.name, LIMIT.item, "name");
    const price = needPrice(it.price, "price");
    const parcel = needPrice(it.parcelExtra ?? 0, "parcel");
    let station = it.station === null || it.station === undefined ? null : needGoes(it.station);
    const pieces = needPieces(it.pieces, price);
    if (pieces) {
      // extras are shared over the pieces too
      if (parcel % pieces) throw new ShopError("uneven", "price doesn't split evenly", { field: "parcel" });
      it.groups.forEach((g, gi) => g?.options?.forEach((o, oi) => {
        if (o?.price % pieces) throw new ShopError("uneven", "price doesn't split evenly", { field: `option:${gi}:${oi}` });
      }));
    }
    needId(it.categoryId);
    if (!one(d, "select 1 from categories where id = ?", it.categoryId)) throw new ShopError("no_category", "category not found");
    if (station === goesOf(d, it.categoryId)) station = null;
    if (it.id !== undefined && !one(d, "select 1 from items where id = ?", needId(it.id))) throw new ShopError("no_item", "item not found");
    if (it.groups.length > LIMIT.groups) throw new ShopError("too_many", "too many groups", { max: LIMIT.groups });
    it.groups.forEach((g, gi) => {
      checkGroup(g, gi);
      if (g.id !== undefined && !(it.id && one(d, "select 1 from option_groups where id = ? and item_id = ?", needId(g.id), it.id)))
        throw new ShopError("bad_id", "group does not belong to this item");
      for (const o of g.options)
        if (o.id !== undefined && !(g.id && one(d, "select 1 from options where id = ? and group_id = ?", needId(o.id), g.id)))
          throw new ShopError("bad_id", "option does not belong to this group");
    });
    if (cheapest(price, it.groups) < 0) {
      const gi = it.groups.findIndex((g) => g.options.some((o) => o.price < 0));
      throw new ShopError("below_zero", "choices take off more than the price", { field: `option:${gi}:${it.groups[gi].options.findIndex((o) => o.price < 0)}` });
    }

    const popular = it.popular === true ? 1 : 0;
    const active = it.active === false ? 0 : 1;
    let id = it.id;
    if (id) {
      // moved to another category, so it joins the end there. its old place means nothing in the new list
      const from = one(d, "select category_id c from items where id = ?", id)!.c;
      if (from !== it.categoryId) run(d, "update items set sort = ? where id = ?", nextSort(d, "items", "category_id = ?", it.categoryId), id);
      run(d, "update items set category_id = ?, name = ?, price = ?, parcel_extra = ?, popular = ?, active = ?, station = ?, pieces = ? where id = ?",
        it.categoryId, name, price, parcel, popular, active, station, pieces, id);
    } else {
      id = topId(d, "items") + 1;
      run(d, "insert into items (id, category_id, name, price, parcel_extra, popular, active, station, pieces, sort) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        id, it.categoryId, name, price, parcel, popular, active, station, pieces, nextSort(d, "items", "category_id = ?", it.categoryId));
    }
    // choices dropped below free up their ids
    keepTopIds(d);

    const keepGroups: number[] = [];
    it.groups.forEach((g, gi) => {
      let gid = g.id;
      if (gid) {
        run(d, "update option_groups set name = ?, multi = ?, sort = ? where id = ?", clean(g.name), g.multi ? 1 : 0, gi, gid);
        const keepOpts: number[] = [];
        g.options.forEach((o, oi) => {
          let oid = o.id;
          if (oid) run(d, "update options set name = ?, price = ?, is_default = ?, sort = ? where id = ?", clean(o.name), o.price, o.isDefault ? 1 : 0, oi, oid);
          else oid = insertOption(d, gid!, o, oi);
          keepOpts.push(oid);
        });
        run(d, `delete from options where group_id = ? and id not in (${keepOpts.join(",")})`, gid);
      } else gid = insertGroup(d, id!, g, gi);
      keepGroups.push(gid);
    });
    const gone = all(d, `select id from option_groups where item_id = ? and id not in (${keepGroups.join(",") || "0"})`, id);
    for (const g of gone) run(d, "delete from options where group_id = ?", g.id as number);
    run(d, `delete from option_groups where item_id = ? and id not in (${keepGroups.join(",") || "0"})`, id);
    return id;
  });
}

// the two things you fix most, without opening the whole item
export function patchItem(d: DB, id: number, p: { price?: number; active?: boolean }) {
  needId(id);
  return tx(d, () => {
    const had = one(d, "select pieces from items where id = ?", id);
    if (!had) throw new ShopError("no_item", "item not found");
    if (p.price !== undefined) {
      const price = needPrice(p.price);
      needPieces(had.pieces, price);
      if (cheapest(price, groupsOf(d, id)) < 0) throw new ShopError("below_zero", "choices take off more than the price", { field: "price" });
      run(d, "update items set price = ? where id = ?", price, id);
    }
    if (p.active !== undefined) run(d, "update items set active = ? where id = ?", p.active ? 1 : 0, id);
  });
}

const goesOf = (d: DB, categoryId: number) =>
  one(d, "select case when self = 1 then 'self' else station end s from categories where id = ?", categoryId)!.s as Goes;

export type Bulk = { station?: Goes; pieces?: number; priceBy?: number; parcelExtra?: number; categoryId?: number; popular?: boolean; active?: boolean };

// the same change on many dishes. all of them or none, so nobody has to work out which ones it reached
export function bulkItems(d: DB, itemIds: number[], p: Bulk) {
  return tx(d, () => {
    if (!Array.isArray(itemIds) || !itemIds.length || itemIds.length > LIMIT.copyTo || !p || typeof p !== "object") throw new ShopError("bad_input", "bad item list");
    if (p.categoryId !== undefined && !one(d, "select 1 from categories where id = ?", needId(p.categoryId))) throw new ShopError("no_category", "category not found");
    const goes = p.station === undefined ? undefined : needGoes(p.station);
    const by = p.priceBy === undefined ? 0 : needAddon(p.priceBy, "priceBy");
    const ids = [...new Set(itemIds.map(needId))];
    for (const id of ids) {
      const it = one(d, "select * from items where id = ?", id);
      if (!it) throw new ShopError("no_item", "item not found");
      try {
        const price = needPrice((it.price as number) + by);
        const pieces = needPieces(p.pieces ?? it.pieces, price);
        const parcel = needPrice(p.parcelExtra ?? it.parcel_extra, "parcel");
        const groups = groupsOf(d, id);
        if (pieces && [parcel, ...groups.flatMap((g) => g.options.map((o) => o.price))].some((n) => n % pieces)) throw new ShopError("uneven", "price doesn't split evenly");
        if (cheapest(price, groups) < 0) throw new ShopError("below_zero", "choices take off more than the price");
        const cat = p.categoryId ?? (it.category_id as number);
        if (cat !== it.category_id) run(d, "update items set sort = ? where id = ?", nextSort(d, "items", "category_id = ?", cat), id);
        // only tidying the menu shouldn't send the tickets to another counter
        const station = goes ?? (it.station as Goes | null) ?? goesOf(d, it.category_id as number);
        run(
          d,
          "update items set price = ?, pieces = ?, parcel_extra = ?, category_id = ?, station = ?, popular = ?, active = ? where id = ?",
          price,
          pieces,
          parcel,
          cat,
          station === goesOf(d, cat) ? null : station,
          (p.popular ?? !!it.popular) ? 1 : 0,
          (p.active ?? !!it.active) ? 1 : 0,
          id,
        );
      } catch (e) {
        // say which one is in the way
        if (e instanceof ShopError) throw new ShopError(e.code, e.message, { ...(e.extra as object), item: it.name });
        throw e;
      }
    }
    return { done: ids.length };
  });
}

// puts one group (new ids) on every listed item. an item that already has a group
// with that name is left alone, so running it twice doesn't pile up copies
export function addGroupTo(d: DB, group: EditGroup, itemIds: number[]) {
  return tx(d, () => {
    checkGroup(group, 0);
    if (!Array.isArray(itemIds) || !itemIds.length || itemIds.length > LIMIT.copyTo) throw new ShopError("bad_input", "bad item list");
    let added = 0;
    let skipped = 0;
    for (const id of new Set(itemIds.map(needId))) {
      const it = one(d, "select pieces, price from items where id = ?", id);
      if (!it) throw new ShopError("no_item", "item not found");
      const pieces = it.pieces as number;
      const uneven = pieces > 0 && group.options.some((o) => o.price % pieces);
      const same = one(d, "select 1 from option_groups where item_id = ? and name = ?", id, clean(group.name));
      const count = all(d, "select id from option_groups where item_id = ?", id).length;
      const below = cheapest(it.price as number, [...groupsOf(d, id), group]) < 0;
      if (same || uneven || below || count >= LIMIT.groups) skipped++;
      else {
        insertGroup(d, id, group, nextSort(d, "option_groups", "item_id = ?", id));
        added++;
      }
    }
    return { added, skipped };
  });
}

// items that were ever ordered are kept (old orders point at them), so "removing" means hiding
export function moveItem(d: DB, id: number, dir: -1 | 1) {
  needId(id);
  needDir(dir);
  return tx(d, () => {
    const it = one(d, "select category_id, active from items where id = ?", id);
    if (!it) throw new ShopError("no_item", "item not found");
    const rows = all(d, "select id, active from items where category_id = ? order by sort, id", it.category_id as number);
    // hidden items sit in their own list on screen, so up and down only mean something among the same kind
    const same = rows.filter((r) => r.active === it.active).map((r) => r.id as number);
    reorder(d, "items", rows.map((r) => r.id as number), id, dir, same);
  });
}

export function addNote(d: DB, station: Station, text: string) {
  const t = needName(text, LIMIT.note);
  run(d, "insert into quick_notes (station, text, sort) values (?, ?, ?)", needStation(station), t, nextSort(d, "quick_notes", "station = ?", station));
}

export function deleteNote(d: DB, id: number) {
  run(d, "delete from quick_notes where id = ? and item_id is null", needId(id));
}

const roles: Role[] = ["waiter", "food", "drink", "cashier", "owner"];

// actor is who is pressing save, so nobody can sack themselves from this screen
export function saveStaff(d: DB, s: EditStaff, actor?: number) {
  return tx(d, () => {
    if (!s || typeof s !== "object") throw new ShopError("bad_input", "bad staff");
    const name = needName(s.name, LIMIT.staff);
    if (!roles.includes(s.role)) throw new ShopError("bad_role", "bad role");
    if (s.pin !== undefined && !(typeof s.pin === "string" && /^\d{4}$/.test(s.pin))) throw new ShopError("bad_pin", "pin must be 4 digits");
    const active = s.active === false ? 0 : 1;
    const canClose = s.canClose === true ? 1 : 0;
    if (s.id !== undefined) {
      needId(s.id);
      if (!one(d, "select 1 from staff where id = ?", s.id)) throw new ShopError("no_staff", "no such staff");
      if (!active && s.id === actor) throw new ShopError("self", "can't deactivate yourself");
      run(d, "update staff set name = ?, role = ?, active = ?, can_close = ? where id = ?", name, s.role, active, canClose, s.id);
      if (s.pin) run(d, "update staff set pin = ? where id = ?", s.pin, s.id);
    } else {
      if (!s.pin) throw new ShopError("bad_pin", "new staff needs a pin");
      s.id = Number(run(d, "insert into staff (name, pin, role, active, can_close) values (?, ?, ?, ?, ?)", name, s.pin, s.role, active, canClose).lastInsertRowid);
    }
    if (s.tableIds !== undefined) {
      if (!Array.isArray(s.tableIds) || s.tableIds.length > LIMIT.tables) throw new ShopError("bad_input", "bad table list");
      run(d, "delete from staff_tables where staff_id = ?", s.id);
      for (const t of new Set(s.tableIds.map(needId))) {
        if (!one(d, "select 1 from tables where id = ? and kind = 'table'", t)) throw new ShopError("no_table", "table not found");
        run(d, "insert into staff_tables (staff_id, table_id) values (?, ?)", s.id, t);
      }
    }
    // never lock everyone out of this screen
    if (!one(d, "select 1 from staff where role = 'owner' and active = 1")) throw new ShopError("last_owner", "need one owner");
    return s.id;
  });
}

function addOneTable(d: DB) {
  const n = (one(d, "select count(*) n from tables where kind = 'table' and active = 1")!.n as number) + 1;
  // reuse a hidden table with the same number so its old orders still line up
  const old = one(d, "select id from tables where kind = 'table' and label = ? and active = 0", String(n));
  if (old) run(d, "update tables set active = 1 where id = ?", old.id as number);
  else run(d, "insert into tables (label, kind, sort) values (?, 'table', ?)", String(n), n);
}

const lastTables = (d: DB, n: number) =>
  all(d, "select id, label from tables where kind = 'table' and active = 1 order by cast(label as integer) desc limit ?", n);

function dropTables(d: DB, n: number) {
  const going = lastTables(d, n);
  const busy = going.filter((t) => one(d, "select 1 from tabs where table_id = ? and status = 'open'", t.id as number));
  if (busy.length) throw new ShopError("table_busy", "table in use", { labels: busy.map((t) => t.label as string).reverse() });
  for (const t of going) run(d, "update tables set active = 0 where id = ?", t.id as number);
}

export function addTable(d: DB) {
  return tx(d, () => addOneTable(d));
}

// only the last table can go, so numbers stay 1..n with no gaps
export function removeTable(d: DB) {
  return tx(d, () => dropTables(d, 1));
}

export function setTables(d: DB, n: number) {
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > LIMIT.tables) throw new ShopError("bad_count", "bad table count", { max: LIMIT.tables });
  return tx(d, () => {
    const have = one(d, "select count(*) n from tables where kind = 'table' and active = 1")!.n as number;
    if (n > have) for (let i = have; i < n; i++) addOneTable(d);
    else if (n < have) dropTables(d, have - n);
  });
}

// hidden, never deleted, old bills still point at them
// rename and hide come in separately, so a rename still in flight can't be undone by the hide
export function savePayMethod(d: DB, m: { id?: number; name?: string; active?: boolean; cash?: boolean }) {
  return tx(d, () => {
    if (m.id === undefined) {
      const name = needName(m.name, LIMIT.pay);
      return Number(run(d, "insert into pay_methods (name, cash, sort) values (?, ?, ?)", name, m.cash ? 1 : 0, nextSort(d, "pay_methods")).lastInsertRowid);
    }
    if (!one(d, "select 1 from pay_methods where id = ?", needId(m.id))) throw new ShopError("not_found", "no such method");
    if (m.name !== undefined) run(d, "update pay_methods set name = ? where id = ?", needName(m.name, LIMIT.pay), m.id);
    if (m.active !== undefined) run(d, "update pay_methods set active = ? where id = ?", m.active ? 1 : 0, m.id);
    // with nothing left no bill could ever close
    if (!one(d, "select 1 from pay_methods where active = 1")) throw new ShopError("last_method", "need one way to pay");
    return m.id;
  });
}

export function movePayMethod(d: DB, id: number, dir: -1 | 1) {
  needId(id);
  needDir(dir);
  return tx(d, () => {
    if (!one(d, "select 1 from pay_methods where id = ?", id)) throw new ShopError("not_found", "no such method");
    reorder(d, "pay_methods", all(d, "select id from pay_methods order by sort, id").map((r) => r.id as number), id, dir);
  });
}
