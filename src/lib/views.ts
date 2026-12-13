import type { DB } from "./db";
import type { LineStatus, PickedOption, Station } from "./shop";

export type BoardTable = {
  id: number;
  label: string;
  part: string | null;
  kind: "table" | "takeaway";
  tabId: number | null;
  waiterId: number | null;
  waiterName: string | null;
  openedAt: number | null;
  waiting: number;
  ready: number;
  served: number;
  oldestWaitingAt: number | null;
  note: string | null;
};

export type Line = {
  id: string;
  round: number;
  itemId: number | null;
  name: string;
  station: Station;
  qty: number;
  pendingCancel: number;
  unitPrice: number;
  options: PickedOption[];
  note: string | null;
  parcel: boolean;
  status: LineStatus;
  createdAt: number;
  readyAt: number | null;
  waiterName: string | null;
};

export type TabView = {
  tabId: number;
  tableId: number;
  // already has the split letter on it, eg "1က"
  label: string;
  part: string | null;
  kind: "table" | "takeaway";
  note: string | null;
  openedAt: number;
  waiterName: string | null;
  lines: Line[];
};

export type ReadyLine = Line & { tableLabel: string; tableKind: "table" | "takeaway"; waiterId: number | null };

export type RecentLine = Line & { tableLabel: string; tableKind: "table" | "takeaway" };

export type KitchenTicket = {
  tabId: number;
  round: number;
  tableLabel: string;
  tableKind: "table" | "takeaway";
  waiterName: string | null;
  tabNote: string | null;
  sentAt: number;
  lines: Line[];
};

export type CancelAsk = {
  id: number;
  lineId: string;
  qty: number;
  askedAt: number;
  askedBy: string | null;
  name: string;
  options: PickedOption[];
  note: string | null;
  parcel: boolean;
  lineStatus: LineStatus;
  tableLabel: string;
  tableKind: "table" | "takeaway";
};

export type MenuOption = { id: number; name: string; price: number; isDefault: boolean; soldOut: boolean };
export type MenuGroup = { id: number; name: string; multi: boolean; options: MenuOption[] };
export type MenuItem = {
  id: number;
  categoryId: number;
  name: string;
  price: number;
  parcelExtra: number;
  popular: boolean;
  soldOut: boolean;
  station: Station;
  groups: MenuGroup[];
};
export type Menu = {
  categories: { id: number; name: string; station: Station }[];
  items: MenuItem[];
  notes: { station: Station; text: string }[];
};

type Row = Record<string, unknown>;

const lineCols = `
  l.*, s.name waiter_name,
    l.qty - coalesce((select sum(qty) from cancels where line_id = l.id and status = 'accepted'), 0) live_qty,
    coalesce((select sum(qty) from cancels where line_id = l.id and status = 'pending'), 0) pending_qty`;
const lineSelect = `select ${lineCols} from lines l left join staff s on s.id = l.waiter_id`;

function toLine(r: Row): Line {
  return {
    id: r.id as string,
    round: r.round as number,
    itemId: (r.item_id as number) ?? null,
    name: r.name as string,
    station: r.station as Station,
    qty: r.live_qty as number,
    pendingCancel: r.pending_qty as number,
    unitPrice: r.unit_price as number,
    options: JSON.parse(r.options as string),
    note: (r.note as string) ?? null,
    parcel: !!r.parcel,
    status: r.status as LineStatus,
    createdAt: r.created_at as number,
    readyAt: (r.ready_at as number) ?? null,
    waiterName: (r.waiter_name as string) ?? null,
  };
}

export function board(d: DB): BoardTable[] {
  const rows = d
    .prepare(
      `select t.id, t.label, t.kind, b.id tab_id, b.part, b.waiter_id, s.name waiter_name, b.opened_at, b.note,
        (select count(*) from lines where tab_id = b.id and status = 'queued') waiting,
        (select count(*) from lines where tab_id = b.id and status = 'ready') ready,
        (select count(*) from lines where tab_id = b.id and status = 'served') served,
        (select min(created_at) from lines where tab_id = b.id and status in ('queued','ready')) oldest
       from tables t
       left join tabs b on b.table_id = t.id and b.status = 'open'
       left join staff s on s.id = b.waiter_id
       where t.active = 1
       order by t.kind, t.sort, t.id, b.part`,
    )
    .all() as Row[];
  return rows.map((r) => ({
    id: r.id as number,
    label: r.label as string,
    part: (r.part as string) ?? null,
    kind: r.kind as "table" | "takeaway",
    tabId: (r.tab_id as number) ?? null,
    waiterId: (r.waiter_id as number) ?? null,
    waiterName: (r.waiter_name as string) ?? null,
    openedAt: (r.opened_at as number) ?? null,
    waiting: (r.waiting as number) ?? 0,
    ready: (r.ready as number) ?? 0,
    served: (r.served as number) ?? 0,
    oldestWaitingAt: (r.oldest as number) ?? null,
    note: (r.note as string) ?? null,
  }));
}

export function tab(d: DB, tabId: number): TabView | null {
  const t = d
    .prepare(
      `select b.id, b.table_id, b.note, b.opened_at, b.status, b.part, t.label, t.kind, s.name waiter_name
       from tabs b join tables t on t.id = b.table_id left join staff s on s.id = b.waiter_id where b.id = ?`,
    )
    .get(tabId) as Row | undefined;
  if (!t || t.status !== "open") return null;
  const lines = (d.prepare(`${lineSelect} where l.tab_id = ? order by l.round, l.created_at`).all(tabId) as Row[]).map(toLine);
  return {
    tabId,
    tableId: t.table_id as number,
    label: `${t.label}${t.part ?? ""}`,
    part: (t.part as string) ?? null,
    kind: t.kind as "table" | "takeaway",
    note: (t.note as string) ?? null,
    openedAt: t.opened_at as number,
    waiterName: (t.waiter_name as string) ?? null,
    lines,
  };
}

export function ready(d: DB): ReadyLine[] {
  const rows = d
    .prepare(
      `select ${lineCols}, t.label || coalesce(b.part, '') table_label, t.kind table_kind, b.waiter_id tab_waiter
       from lines l join tabs b on b.id = l.tab_id join tables t on t.id = b.table_id
       left join staff s on s.id = l.waiter_id
       where l.status = 'ready' order by l.ready_at`,
    )
    .all() as Row[];
  return rows.map((r) => ({
    ...toLine(r),
    tableLabel: r.table_label as string,
    tableKind: r.table_kind as "table" | "takeaway",
    waiterId: (r.tab_waiter as number) ?? null,
  }));
}

export function kitchen(d: DB, station: Station) {
  const rows = d
    .prepare(
      `${lineSelect} where l.station = ? and l.status = 'queued' order by l.created_at`,
    )
    .all(station) as Row[];
  const tabInfo = d.prepare(
    "select b.note, t.label || coalesce(b.part, '') label, t.kind from tabs b join tables t on t.id = b.table_id where b.id = ?",
  );
  const tickets = new Map<string, KitchenTicket>();
  for (const r of rows) {
    const key = `${r.tab_id}:${r.round}`;
    let tk = tickets.get(key);
    if (!tk) {
      const info = tabInfo.get(r.tab_id as number) as Row;
      tk = {
        tabId: r.tab_id as number,
        round: r.round as number,
        tableLabel: info.label as string,
        tableKind: info.kind as "table" | "takeaway",
        waiterName: (r.waiter_name as string) ?? null,
        tabNote: (info.note as string) ?? null,
        sentAt: r.created_at as number,
        lines: [],
      };
      tickets.set(key, tk);
    }
    tk.lines.push(toLine(r));
  }

  const recent = (
    d
      .prepare(
        `select ${lineCols}, t.label || coalesce(b.part, '') tlabel, t.kind tkind from lines l
         left join staff s on s.id = l.waiter_id join tabs b on b.id = l.tab_id join tables t on t.id = b.table_id
         where l.station = ? and l.status in ('ready','served') and l.ready_at > ? order by l.ready_at desc limit 12`,
      )
      .all(station, Date.now() - 15 * 60_000) as Row[]
  ).map((r): RecentLine => ({ ...toLine(r), tableLabel: r.tlabel as string, tableKind: r.tkind as "table" | "takeaway" }));

  const cancels = (
    d
      .prepare(
        `select c.id, c.line_id, c.qty, c.asked_at, s.name asked_by, l.name, l.options, l.note, l.parcel, l.status, t.label || coalesce(b.part, '') label, t.kind
         from cancels c join lines l on l.id = c.line_id join tabs b on b.id = l.tab_id join tables t on t.id = b.table_id
         left join staff s on s.id = c.asked_by
         where c.status = 'pending' and l.station = ? order by c.asked_at`,
      )
      .all(station) as Row[]
  ).map(
    (r): CancelAsk => ({
      id: r.id as number,
      lineId: r.line_id as string,
      qty: r.qty as number,
      askedAt: r.asked_at as number,
      askedBy: (r.asked_by as string) ?? null,
      name: r.name as string,
      options: JSON.parse(r.options as string),
      note: (r.note as string) ?? null,
      parcel: !!r.parcel,
      lineStatus: r.status as LineStatus,
      tableLabel: r.label as string,
      tableKind: r.kind as "table" | "takeaway",
    }),
  );

  // whole items and single choices (one kind of noodle) both count as sold out
  const soldOut = d
    .prepare(
      `select i.id, i.name from items i join categories c on c.id = i.category_id where c.station = ? and i.sold_out = 1 and i.active = 1
       union all
       select -o.id, i.name || ' (' || o.name || ')' from options o join option_groups g on g.id = o.group_id
         join items i on i.id = g.item_id join categories c on c.id = i.category_id
       where c.station = ? and o.sold_out = 1 and i.active = 1`,
    )
    .all(station, station) as { id: number; name: string }[];

  return { tickets: [...tickets.values()], recent, cancels, soldOut };
}

export function menu(d: DB): Menu {
  const categories = (d.prepare("select id, name, station from categories order by sort, id").all() as Row[]).map((r) => ({
    id: r.id as number,
    name: r.name as string,
    station: r.station as Station,
  }));
  const groups = d.prepare("select id, item_id, name, multi from option_groups order by sort, id").all() as Row[];
  const options = d.prepare("select id, group_id, name, price, is_default, sold_out from options order by sort, id").all() as Row[];
  const items = (
    d
      .prepare(
        "select i.*, c.station from items i join categories c on c.id = i.category_id where i.active = 1 order by c.sort, i.sort, i.id",
      )
      .all() as Row[]
  ).map(
    (r): MenuItem => ({
      id: r.id as number,
      categoryId: r.category_id as number,
      name: r.name as string,
      price: r.price as number,
      parcelExtra: r.parcel_extra as number,
      popular: !!r.popular,
      soldOut: !!r.sold_out,
      station: r.station as Station,
      groups: groups
        .filter((g) => g.item_id === r.id)
        .map((g) => ({
          id: g.id as number,
          name: g.name as string,
          multi: !!g.multi,
          options: options
            .filter((o) => o.group_id === g.id)
            .map((o) => ({ id: o.id as number, name: o.name as string, price: o.price as number, isDefault: !!o.is_default, soldOut: !!o.sold_out })),
        })),
    }),
  );
  const notes = (d.prepare("select station, text from quick_notes where item_id is null order by sort").all() as Row[]).map((r) => ({
    station: r.station as Station,
    text: r.text as string,
  }));
  return { categories, items, notes };
}

export type Decision = { id: number; accepted: boolean; name: string; qty: number; tableLabel: string; tableKind: "table" | "takeaway" };

// the counter's answers to this waiter's cancel requests, so their tablet can tell them
export function decisions(d: DB, staffId: number, since = Date.now() - 10 * 60_000): Decision[] {
  return (
    d
      .prepare(
        `select c.id, c.status, c.qty, l.name, t.label || coalesce(b.part, '') label, t.kind
         from cancels c join lines l on l.id = c.line_id join tabs b on b.id = l.tab_id join tables t on t.id = b.table_id
         where c.asked_by = ? and c.status != 'pending' and c.decided_at > ? order by c.decided_at`,
      )
      .all(staffId, since) as Row[]
  ).map((r) => ({
    id: r.id as number,
    accepted: r.status === "accepted",
    name: r.name as string,
    qty: r.qty as number,
    tableLabel: r.label as string,
    tableKind: r.kind as "table" | "takeaway",
  }));
}
