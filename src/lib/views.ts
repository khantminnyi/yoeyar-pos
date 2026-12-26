import type { DB } from "./db";
import { dayStart, COUNTER, GOES, isOut, slowNow, UNUSED, type Goes, type LineStatus, type PickedOption, type Station } from "./shop";

export type BoardTable = {
  id: number;
  label: string;
  part: string | null;
  kind: "table" | "takeaway";
  tabId: number | null;
  waiterId: number | null;
  // who looks after it, empty when nobody was picked
  staffIds: number[];
  waiterName: string | null;
  openedAt: number | null;
  waiting: number;
  ready: number;
  served: number;
  oldestWaitingAt: number | null;
  note: string | null;
  // what they owe so far
  total: number;
  // pushed up against another table, that one has the order
  joinedTo: string | null;
};

export type Line = {
  id: string;
  round: number;
  itemId: number | null;
  name: string;
  station: Goes;
  qty: number;
  // paid by the piece, this many to a serving. 0 = normal
  pieces: number;
  // of those, how many came back untouched
  unused: number;
  pendingCancel: number;
  // accepted cancels and take offs, so a served line can show what came off the bill
  takenOff?: number;
  offWhy?: string | null;
  cancelId: number | null;
  // what was asked for is a change, the line isn't going away
  changing: boolean;
  unitPrice: number;
  options: PickedOption[];
  note: string | null;
  parcel: boolean;
  status: LineStatus;
  createdAt: number;
  readyAt: number | null;
  servedAt: number | null;
  waiterName: string | null;
};

export type TabView = {
  tabId: number;
  tableId: number;
  // already has the split letter on it, eg "1A"
  label: string;
  part: string | null;
  kind: "table" | "takeaway";
  note: string | null;
  openedAt: number;
  waiterName: string | null;
  // other tables sharing this order
  joined: { id: number; label: string }[];
  canSplit: boolean;
  lines: Line[];
};

export type ReadyLine = Line & {
  tableLabel: string;
  tableKind: "table" | "takeaway";
  waiterId: number | null;
  staffIds: number[];
  sentBy: number | null;
  tabId: number;
};

export type RecentLine = Line & {
  tableLabel: string;
  tableKind: "table" | "takeaway";
};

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
  // set when it should be made differently instead
  to: { qty: number; options: PickedOption[]; note: string | null; parcel: boolean } | null;
  tableLabel: string;
  tableKind: "table" | "takeaway";
};

export type MenuOption = {
  id: number;
  name: string;
  price: number;
  isDefault: boolean;
  soldOut: boolean;
};
export type MenuGroup = {
  id: number;
  name: string;
  multi: boolean;
  options: MenuOption[];
};
export type MenuItem = {
  id: number;
  categoryId: number;
  name: string;
  price: number;
  parcelExtra: number;
  popular: boolean;
  soldOut: boolean;
  // about how many minutes it takes right now, 0 = the usual
  slow: number;
  station: Goes;
  // the counter that says when it ran out
  counter: Station;
  pieces: number;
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
    coalesce((select sum(qty) from cancels where line_id = l.id and status = 'pending'), 0) pending_qty,
    coalesce((select sum(qty) from cancels where line_id = l.id and status = 'accepted' and why is not null), 0) off_qty,
    coalesce((select sum(qty) from cancels where line_id = l.id and status = 'accepted' and why = '${UNUSED}'), 0) unused_qty,
    (select group_concat(distinct why) from cancels where line_id = l.id and status = 'accepted' and why is not null) off_why,
    (select min(id) from cancels where line_id = l.id and status = 'pending') cancel_id,
    exists(select 1 from cancels where line_id = l.id and status = 'pending' and new_line is not null) changing`;
const lineSelect = `select ${lineCols} from lines l left join staff s on s.id = l.waiter_id`;

function changedTo(json: string) {
  const p = JSON.parse(json) as { qty: number; options: PickedOption[]; note: string | null; parcel: boolean };
  return { qty: p.qty, options: p.options, note: p.note, parcel: p.parcel };
}

function toLine(r: Row): Line {
  return {
    id: r.id as string,
    round: r.round as number,
    itemId: (r.item_id as number) ?? null,
    name: r.name as string,
    station: r.station as Goes,
    qty: r.live_qty as number,
    pieces: r.pieces as number,
    unused: r.unused_qty as number,
    pendingCancel: r.pending_qty as number,
    takenOff: r.off_qty as number,
    offWhy: (r.off_why as string) ?? null,
    cancelId: (r.cancel_id as number) ?? null,
    changing: !!r.changing,
    unitPrice: r.unit_price as number,
    options: JSON.parse(r.options as string),
    note: (r.note as string) ?? null,
    parcel: !!r.parcel,
    status: r.status as LineStatus,
    createdAt: r.created_at as number,
    readyAt: (r.ready_at as number) ?? null,
    servedAt: (r.served_at as number) ?? null,
    waiterName: (r.waiter_name as string) ?? null,
  };
}

function staffOf(d: DB) {
  const by = new Map<number, number[]>();
  const rows = d
    .prepare("select x.table_id t, x.staff_id s from staff_tables x join staff s on s.id = x.staff_id and s.active = 1 and s.role = 'waiter'")
    .all() as { t: number; s: number }[];
  for (const r of rows) by.set(r.t, [...(by.get(r.t) ?? []), r.s]);
  // whoever has the table that got pushed up against another one hears about that order too
  const joins = d.prepare("select j.table_id t, b.table_id host from joined j join tabs b on b.id = j.tab_id where b.status = 'open'").all() as { t: number; host: number }[];
  const own = new Map(by);
  for (const j of joins) by.set(j.host, [...new Set([...(by.get(j.host) ?? []), ...(own.get(j.t) ?? [])])]);
  return by;
}

export function board(d: DB): BoardTable[] {
  const staff = staffOf(d);
  const rows = d
    .prepare(
      `select t.id, t.label, t.kind, b.id tab_id, b.part, coalesce(b.waiter_id, h.waiter_id) waiter_id, s.name waiter_name,
        case when b.id is null then ht.label || coalesce(h.part, '') end joined_to, b.opened_at, b.note,
        (select coalesce(sum(l.unit_price * (l.qty - coalesce((select sum(qty) from cancels where line_id = l.id and status = 'accepted'), 0))), 0)
         from lines l where l.tab_id = b.id and l.status != 'cancelled') total,
        (select count(*) from lines where tab_id = b.id and status = 'queued') waiting,
        (select count(*) from lines where tab_id = b.id and status = 'ready') ready,
        (select count(*) from lines where tab_id = b.id and status = 'served') served,
        (select min(created_at) from lines where tab_id = b.id and status = 'queued') oldest
       from tables t
       left join tabs b on b.table_id = t.id and b.status = 'open'
       left join joined j on j.table_id = t.id
       left join tabs h on h.id = j.tab_id and h.status = 'open'
       left join tables ht on ht.id = h.table_id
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
    staffIds: staff.get(r.id as number) ?? [],
    waiterName: (r.waiter_name as string) ?? null,
    openedAt: (r.opened_at as number) ?? null,
    waiting: (r.waiting as number) ?? 0,
    ready: (r.ready as number) ?? 0,
    served: (r.served as number) ?? 0,
    oldestWaitingAt: (r.oldest as number) ?? null,
    note: (r.note as string) ?? null,
    total: (r.total as number) ?? 0,
    joinedTo: (r.joined_to as string) ?? null,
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
  const lines = (d.prepare(
        // the old side of a change isn't a cancelled dish, the new line stands in its place
        `${lineSelect} where l.tab_id = ? and not (l.status = 'cancelled' and exists(select 1 from lines n where n.changed_from = l.id))
         order by l.round, l.created_at`,
      ).all(tabId) as Row[]).map(toLine);
  return {
    tabId,
    tableId: t.table_id as number,
    label: `${t.label}${t.part ?? ""}`,
    part: (t.part as string) ?? null,
    kind: t.kind as "table" | "takeaway",
    note: (t.note as string) ?? null,
    openedAt: t.opened_at as number,
    waiterName: (t.waiter_name as string) ?? null,
    joined: d.prepare("select t.id, t.label from joined j join tables t on t.id = j.table_id where j.tab_id = ? order by t.sort, t.id").all(tabId) as { id: number; label: string }[],
    canSplit: t.kind === "table" && (d.prepare("select count(*) c from tabs where table_id = ? and status = 'open'").get(t.table_id as number) as { c: number }).c < 2,
    lines,
  };
}

export function ready(d: DB): ReadyLine[] {
  const staff = staffOf(d);
  const rows = d
    .prepare(
      `select ${lineCols}, t.label || coalesce(b.part, '') table_label, t.kind table_kind, b.waiter_id tab_waiter, b.table_id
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
    staffIds: staff.get(r.table_id as number) ?? [],
    sentBy: (r.waiter_id as number) ?? null,
    tabId: r.tab_id as number,
  }));
}

export function kitchen(d: DB, station: Station) {
  const rows = d.prepare(`${lineSelect} where l.station = ? and l.status = 'queued' order by l.created_at`).all(station) as Row[];
  const tabInfo = d.prepare("select b.note, t.label || coalesce(b.part, '') label, t.kind from tabs b join tables t on t.id = b.table_id where b.id = ?");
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

  // the + keeps sqlite off the status index. nearly every line ever sold is 'served', so it read a year of them each time
  const recent = (
    d
      .prepare(
        `select ${lineCols}, t.label || coalesce(b.part, '') tlabel, t.kind tkind from lines l
         left join staff s on s.id = l.waiter_id join tabs b on b.id = l.tab_id join tables t on t.id = b.table_id
         where l.station = ? and +l.status in ('ready','served') and l.ready_at > ? order by l.ready_at desc limit 12`,
      )
      .all(station, Date.now() - 15 * 60_000) as Row[]
  ).map((r): RecentLine => ({
    ...toLine(r),
    tableLabel: r.tlabel as string,
    tableKind: r.tkind as "table" | "takeaway",
  }));

  const cancels = (
    d
      .prepare(
        `select c.id, c.line_id, c.qty, c.asked_at, c.new_line, s.name asked_by, l.name, l.options, l.note, l.parcel, l.status, t.label || coalesce(b.part, '') label, t.kind
         from cancels c join lines l on l.id = c.line_id join tabs b on b.id = l.tab_id join tables t on t.id = b.table_id
         left join staff s on s.id = c.asked_by
         where c.status = 'pending' and l.station = ? order by c.asked_at`,
      )
      .all(station) as Row[]
  ).map((r): CancelAsk => ({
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
    to: r.new_line ? changedTo(r.new_line as string) : null,
    tableLabel: r.label as string,
    tableKind: r.kind as "table" | "takeaway",
  }));

  // whole items and single choices (one kind of noodle) both count as sold out
  const soldOut = d
    .prepare(
      `select i.id, i.name from items i join categories c on c.id = i.category_id where ${COUNTER} = ? and i.sold_out >= ? and i.active = 1
       union all
       select -o.id, i.name || ' (' || o.name || ')' from options o join option_groups g on g.id = o.group_id
         join items i on i.id = g.item_id join categories c on c.id = i.category_id
       where ${COUNTER} = ? and o.sold_out >= ? and i.active = 1`,
    )
    .all(station, Math.max(1, dayStart()), station, Math.max(1, dayStart())) as { id: number; name: string }[];

  const slow = d
    .prepare(
      `select count(*) n from items i join categories c on c.id = i.category_id
       where ${COUNTER} = ? and i.active = 1 and i.slow_min > 0 and i.slow_at >= ?`,
    )
    .get(station, Math.max(1, dayStart())) as { n: number };

  return { tickets: [...tickets.values()], recent, cancels, soldOut, slow: slow.n };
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
    d.prepare(`select i.*, ${GOES} goes, ${COUNTER} counter from items i join categories c on c.id = i.category_id
       where i.active = 1 order by c.sort, i.sort, i.id`).all() as Row[]
  ).map((r): MenuItem => ({
    id: r.id as number,
    categoryId: r.category_id as number,
    name: r.name as string,
    price: r.price as number,
    parcelExtra: r.parcel_extra as number,
    popular: !!r.popular,
    soldOut: isOut(r.sold_out),
    slow: isOut(r.sold_out) ? 0 : slowNow(r.slow_min, r.slow_at),
    station: r.goes as Goes,
    counter: r.counter as Station,
    pieces: r.pieces as number,
    groups: groups
      .filter((g) => g.item_id === r.id)
      .map((g) => ({
        id: g.id as number,
        name: g.name as string,
        multi: !!g.multi,
        options: options
          .filter((o) => o.group_id === g.id)
          .map((o) => ({
            id: o.id as number,
            name: o.name as string,
            price: o.price as number,
            isDefault: !!o.is_default,
            soldOut: isOut(o.sold_out),
          })),
      })),
  }));
  const notes = (d.prepare("select station, text from quick_notes where item_id is null order by sort").all() as Row[]).map((r) => ({
    station: r.station as Station,
    text: r.text as string,
  }));
  return { categories, items, notes };
}

export type Decision = {
  id: number;
  accepted: boolean;
  change: boolean;
  name: string;
  qty: number;
  tableLabel: string;
  tableKind: "table" | "takeaway";
};

// the counter's answers to this waiter's cancel requests, so their tablet can tell them
export function decisions(d: DB, staffId: number, since = Date.now() - 10 * 60_000): Decision[] {
  return (
    d
      .prepare(
        `select c.id, c.status, c.qty, c.new_line, l.name, t.label || coalesce(b.part, '') label, t.kind
         from cancels c join lines l on l.id = c.line_id join tabs b on b.id = l.tab_id join tables t on t.id = b.table_id
         where c.asked_by = ? and c.status != 'pending' and c.decided_by is not c.asked_by and c.decided_at > ? order by c.decided_at`,
      )
      .all(staffId, since) as Row[]
  ).map((r) => ({
    id: r.id as number,
    accepted: r.status === "accepted",
    change: !!r.new_line,
    name: r.name as string,
    qty: r.qty as number,
    tableLabel: r.label as string,
    tableKind: r.kind as "table" | "takeaway",
  }));
}

export type PayMethod = { id: number; name: string; cash: boolean };

export function payMethods(d: DB): PayMethod[] {
  return (d.prepare("select id, name, cash from pay_methods where active = 1 order by sort, id").all() as Row[]).map((r) => ({
    id: r.id as number,
    name: r.name as string,
    cash: !!r.cash,
  }));
}

export type PaidTab = {
  tabId: number;
  label: string;
  kind: "table" | "takeaway";
  total: number;
  method: string;
  methodId: number | null;
  closedAt: number;
  closedBy: string | null;
  waiterName: string | null;
};

export type PaidBill = PaidTab & { lines: Line[] };

// what was on a bill, without the cancelled ones. the days screen uses it too
export function billLinesOf(d: DB, tabId: number): Line[] {
  return (d.prepare(`${lineSelect} where l.tab_id = ? and l.status != 'cancelled' order by l.round, l.created_at`).all(tabId) as Row[]).map(toLine);
}

// tabs closed before paying was a thing have no total, so work it out.
// empty tables closed by mistake took no money, they're just noise, unless something came off the bill
const paidQuery = (one: boolean) => `select * from (
  select b.id, t.label || coalesce(b.part, '') label, t.kind, b.pay_method, b.pay_method_id, b.closed_at, c.name closer, w.name waiter,
    coalesce(b.total, (select sum(l.unit_price * (l.qty - coalesce((select sum(qty) from cancels where line_id = l.id and status = 'accepted'), 0)))
      from lines l where l.tab_id = b.id and l.status != 'cancelled'), 0) total
  from tabs b join tables t on t.id = b.table_id left join staff c on c.id = b.closed_by left join staff w on w.id = b.waiter_id
  where b.status = 'closed' and b.closed_at >= ? ${one ? "and b.id = ?" : ""}
) p where p.total > 0 or exists (
  select 1 from lines l join cancels x on x.line_id = l.id
  where l.tab_id = p.id and l.status != 'cancelled' and x.status = 'accepted' and x.why is not null
) order by p.closed_at desc`;

function toPaid(r: Row): PaidTab {
  return {
    tabId: r.id as number,
    label: r.label as string,
    kind: r.kind as "table" | "takeaway",
    total: r.total as number,
    method: (r.pay_method as string) ?? "",
    methodId: (r.pay_method_id as number) ?? null,
    closedAt: r.closed_at as number,
    closedBy: (r.closer as string) ?? null,
    waiterName: (r.waiter as string) ?? null,
  };
}

// no lines here. the cashier's screen asks for this after every change in the shop, and a busy day is
// hundreds of bills. paidBill has the lines for the one they open
export function paidSince(d: DB, since: number): PaidTab[] {
  return (d.prepare(paidQuery(false)).all(since) as Row[]).map(toPaid);
}

export function paidBill(d: DB, tabId: number, since: number): PaidBill | null {
  const r = d.prepare(paidQuery(true)).get(since, tabId) as Row | undefined;
  return r ? { ...toPaid(r), lines: billLinesOf(d, tabId) } : null;
}
