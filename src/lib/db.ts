import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const schema = `
create table if not exists staff (
  id integer primary key,
  name text not null,
  pin text not null,
  role text not null check (role in ('waiter','food','drink','cashier','owner')),
  active integer not null default 1
);

create table if not exists categories (
  id integer primary key,
  name text not null,
  station text not null check (station in ('food','drink')),
  sort integer not null default 0
);

create table if not exists items (
  id integer primary key,
  category_id integer not null references categories(id),
  name text not null,
  price integer not null,
  popular integer not null default 0,
  sold_out integer not null default 0,
  active integer not null default 1,
  sort integer not null default 0
);

-- one group = one question about an item, eg sweetness. multi = can pick several
create table if not exists option_groups (
  id integer primary key,
  item_id integer not null references items(id),
  name text not null,
  multi integer not null default 0,
  sort integer not null default 0
);

create table if not exists options (
  id integer primary key,
  group_id integer not null references option_groups(id),
  name text not null,
  price integer not null default 0,
  is_default integer not null default 0,
  sort integer not null default 0
);

-- quick remark buttons. item_id null means it shows for every item at that station
create table if not exists quick_notes (
  id integer primary key,
  item_id integer references items(id),
  station text,
  text text not null,
  sort integer not null default 0
);

create table if not exists tables (
  id integer primary key,
  label text not null,
  kind text not null default 'table' check (kind in ('table','takeaway')),
  sort integer not null default 0,
  active integer not null default 1
);

create table if not exists tabs (
  id integer primary key,
  table_id integer not null references tables(id),
  status text not null default 'open' check (status in ('open','closed')),
  waiter_id integer references staff(id),
  note text,
  opened_at integer not null,
  closed_at integer
);

create table if not exists lines (
  id text primary key,
  tab_id integer not null references tabs(id),
  round integer not null,
  item_id integer references items(id),
  name text not null,
  station text not null,
  qty integer not null,
  unit_price integer not null,
  options text not null default '[]',
  note text,
  status text not null default 'queued' check (status in ('queued','ready','served','cancelled')),
  waiter_id integer references staff(id),
  created_at integer not null,
  ready_at integer,
  served_at integer,
  served_by integer references staff(id)
);

-- asking the kitchen to drop some of a line. accepted ones come off the qty
create table if not exists cancels (
  id integer primary key,
  line_id text not null references lines(id),
  qty integer not null,
  status text not null default 'pending' check (status in ('pending','accepted','refused')),
  asked_by integer references staff(id),
  asked_at integer not null,
  decided_by integer references staff(id),
  decided_at integer
);

create index if not exists lines_tab on lines(tab_id);
create index if not exists lines_status on lines(status);
create index if not exists tabs_status on tabs(status);
create index if not exists cancels_status on cancels(status);
`;

export type DB = DatabaseSync;

export function openDb(file: string): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("pragma journal_mode = wal; pragma foreign_keys = on; pragma busy_timeout = 3000;");
  db.exec(schema);
  migrate(db);
  return db;
}

// columns added after the first install. sqlite has no "add column if not exists",
// so look before adding
const added: [table: string, column: string, type: string][] = [
  ["items", "parcel_extra", "integer not null default 0"],
  ["options", "sold_out", "integer not null default 0"],
  ["staff", "can_close", "integer not null default 0"],
  ["tabs", "part", "text"],
  ["lines", "parcel", "integer not null default 0"],
];

function migrate(db: DB) {
  for (const [table, column, type] of added) {
    const cols = db.prepare(`pragma table_info(${table})`).all() as { name: string }[];
    if (cols.some((c) => c.name === column)) continue;
    db.exec(`alter table ${table} add column ${column} ${type}`);
    // cashiers could always close tables before this was a setting, don't take it away on upgrade
    if (column === "can_close") db.exec("update staff set can_close = 1 where role = 'cashier'");
  }
}

// next dev reloads modules, so keep one connection on globalThis
const g = globalThis as unknown as { shopDb?: DB };

export function db(): DB {
  if (!g.shopDb) {
    g.shopDb = openDb(process.env.SHOP_DB ?? path.join(process.cwd(), "data", "shop.db"));
  }
  return g.shopDb;
}

export function tx<T>(d: DB, fn: () => T): T {
  d.exec("begin immediate");
  try {
    const out = fn();
    d.exec("commit");
    return out;
  } catch (e) {
    d.exec("rollback");
    throw e;
  }
}
