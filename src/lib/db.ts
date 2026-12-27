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

-- how a bill got paid. cash is the one that needs change worked out
create table if not exists pay_methods (
  id integer primary key,
  name text not null,
  cash integer not null default 0,
  active integer not null default 1,
  sort integer not null default 0
);

-- shop name, phone and so on, for the receipt
create table if not exists settings (
  key text primary key,
  value text not null
);

-- one row per shop day, keyed by the 5am it started at. the float goes in when the
-- first person opens the drawer, the count when they close up
create table if not exists days (
  start integer primary key,
  opening_cash integer,
  counted_cash integer,
  expected_cash integer,
  note text,
  closed_by integer references staff(id),
  closed_at integer
);

-- cash in or out of the drawer that isn't a bill: market money, ice, change from the bank
create table if not exists cash_moves (
  id integer primary key,
  amount integer not null,
  out integer not null default 1,
  note text not null,
  by integer references staff(id),
  at integer not null,
  removed_at integer
);

-- things done to a bill after the fact, so the owner can see who and when
create table if not exists bill_log (
  id integer primary key,
  at integer not null,
  by integer references staff(id),
  -- off, off_undone, reopen, method, cancelled, empty, float, counted. see BillEvent in shop.ts
  what text not null,
  tab_id integer references tabs(id),
  amount integer not null default 0,
  detail text
);

-- which tables a waiter looks after
create table if not exists staff_tables (
  staff_id integer not null references staff(id),
  table_id integer not null references tables(id),
  primary key (staff_id, table_id)
);

-- an empty table pushed up against another one, it shares that order until it's paid
create table if not exists joined (
  table_id integer primary key references tables(id),
  tab_id integer not null references tabs(id)
);

-- things bought for the kitchen. low = put it on the shopping list at this many or fewer
create table if not exists stock_items (
  id integer primary key,
  name text not null,
  unit text not null,
  low real not null default 0,
  active integer not null default 1
);

-- fix is a recount, its qty is what was really there. day is the 5am start of the day it belongs to
create table if not exists stock_moves (
  id integer primary key,
  item_id integer not null references stock_items(id),
  kind text not null check (kind in ('buy','use','fix')),
  qty real not null,
  cost integer not null default 0,
  day integer not null,
  at integer not null,
  by integer references staff(id),
  removed_at integer,
  removed_by integer
);

-- wages, rent, the electric bill
create table if not exists costs (
  id integer primary key,
  name text not null,
  amount integer not null,
  day integer not null,
  at integer not null,
  by integer references staff(id),
  removed_at integer,
  removed_by integer
);

create index if not exists stock_moves_item on stock_moves(item_id, day);
create index if not exists stock_moves_day on stock_moves(day);
create index if not exists costs_day on costs(day);
create index if not exists bill_log_at on bill_log(at);
create index if not exists tabs_closed on tabs(closed_at);
create index if not exists cash_moves_at on cash_moves(at);
create index if not exists lines_tab on lines(tab_id);
create index if not exists lines_status on lines(status);
create index if not exists tabs_status on tabs(status);
create index if not exists cancels_status on cancels(status);

-- without these every screen refresh walks a whole year of orders
create index if not exists cancels_line on cancels(line_id, status);
create index if not exists cancels_decided on cancels(asked_by, decided_at);
create index if not exists lines_tab_status on lines(tab_id, status);
create index if not exists lines_ready_at on lines(ready_at);
create index if not exists lines_item on lines(item_id);
create index if not exists tabs_status_closed on tabs(status, closed_at);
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
  // filled in when the bill is paid. pay_method is the name as it was then, so renaming
  // a method later doesn't rewrite old bills
  ["tabs", "total", "integer"],
  ["tabs", "pay_method", "text"],
  ["tabs", "pay_method_id", "integer"],
  ["tabs", "closed_by", "integer"],
  // the customer wants to pay and the waiter has told the cashier
  ["tabs", "bill_asked_at", "integer"],
  // why something already served came off the bill
  ["cancels", "why", "text"],
  ["tables", "created_at", "integer"],
  ["cash_moves", "removed_by", "integer"],
  ["days", "opening_by", "integer"],
  // which counter login said it was ready, for the owner's history
  ["lines", "ready_by", "integer"],
  // one portion of a bigger line marked ready on its own. it points back at the line the rest is still on
  ["lines", "split_from", "text"],
  // waiter picks it up themselves, no counter involved. the check on categories.station only knows
  // food and drink and sqlite can't loosen a check, so it sits beside it
  ["categories", "self", "integer not null default 0"],
  // food, drink or self. empty follows the category
  ["items", "station", "text"],
  // sold by the serving but paid by the piece, eg 4 cigarettes. 0 = normal
  ["items", "pieces", "integer not null default 0"],
  ["lines", "pieces", "integer not null default 0"],
  ["bill_log", "line_id", "text"],
  // still sold, but the counter says it takes about this many minutes right now
  ["items", "slow_min", "integer not null default 0"],
  ["items", "slow_at", "integer not null default 0"],
  // the waiter wants it different, not gone. what it turns into if the counter says yes
  ["cancels", "new_line", "text"],
  ["lines", "changed_from", "text"],
];

function migrate(db: DB) {
  for (const [table, column, type] of added) {
    const cols = db.prepare(`pragma table_info(${table})`).all() as { name: string }[];
    if (cols.some((c) => c.name === column)) continue;
    db.exec(`alter table ${table} add column ${column} ${type}`);
    // cashiers could always close tables before this was a setting, don't take it away on upgrade
    if (column === "can_close") db.exec("update staff set can_close = 1 where role = 'cashier'");
  }
  // not in schema, an older db doesn't have the column yet when that runs
  db.exec("create index if not exists lines_changed on lines(changed_from)");
  // comparing months adds up every bill, this answers it without opening each one
  db.exec("create index if not exists tabs_paid on tabs(status, closed_at, total)");
  if (!db.prepare("select 1 from pay_methods").get()) {
    const add = db.prepare("insert into pay_methods (name, cash, sort) values (?, ?, ?)");
    [["ငွေသား", 1], ["KBZPay", 0], ["AYA Pay", 0], ["Wave Pay", 0]].forEach(([n, c], i) => add.run(n, c, i));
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
