import type { PickedOption } from "./shop";
import type { Line, MenuItem } from "./views";

export type Draft = {
  id: string;
  itemId: number;
  qty: number;
  optionIds: number[];
  note: string;
  parcel: boolean;
};

export type Kind = Omit<Draft, "id" | "qty">;

export const MAX_QTY = 99;
// a draft nobody touched for this long belongs to a table that is long gone
export const DRAFT_MAX_AGE = 24 * 3600 * 1000;
export const DRAFT_PREFIX = "draft:";

export function clampQty(n: number) {
  return Math.min(MAX_QTY, Math.max(1, Math.floor(n) || 1));
}

export function sameKind(a: Kind, b: Kind) {
  return a.itemId === b.itemId && a.note === b.note && !!a.parcel === !!b.parcel && [...a.optionIds].sort().join() === [...b.optionIds].sort().join();
}

// sold out as a whole, or every choice of a pick-one question is gone
export function itemOut(i: MenuItem) {
  return i.soldOut || i.groups.some((g) => !g.multi && g.options.every((o) => o.soldOut));
}

// the item itself, or one of the options picked on this line, ran out
export function draftOut(d: Kind, i: MenuItem) {
  return itemOut(i) || i.groups.some((g) => g.options.some((o) => o.soldOut && d.optionIds.includes(o.id)));
}

// frozen ids are lines that are in a send right now, they must keep their id and qty
export function addLine(cur: Draft[], add: Kind & { qty: number }, mkId: () => string, replaceId?: string, frozen?: ReadonlySet<string>): Draft[] {
  const at = replaceId ? cur.findIndex((d) => d.id === replaceId) : -1;
  const rest = at >= 0 ? cur.filter((_, i) => i !== at) : cur;
  const match = rest.find((d) => sameKind(d, add) && !frozen?.has(d.id));
  // any change gets a fresh id, in case the old one already reached the server
  if (match) return rest.map((d) => (d === match ? { ...d, id: mkId(), qty: clampQty(d.qty + add.qty) } : d));
  const line: Draft = { id: mkId(), itemId: add.itemId, qty: clampQty(add.qty), optionIds: add.optionIds, note: add.note, parcel: add.parcel };
  if (at < 0) return [...rest, line];
  return [...rest.slice(0, at), line, ...rest.slice(at)];
}

export function setQty(cur: Draft[], id: string, qty: number, mkId: () => string): Draft[] {
  return cur.flatMap((d) => (d.id !== id ? [d] : qty < 1 ? [] : [{ ...d, id: mkId(), qty: clampQty(qty) }]));
}

export type Matched = {
  ids: number[];
  // names of what could not be carried over, renamed, removed or sold out
  lost: string[];
  // false when the waiter has to answer something (a lost choice, or a pick-one question with no answer)
  ok: boolean;
};

// options of a sent line come back by group and option name, ids can't be trusted after the menu was edited
export function matchOptions(item: MenuItem, picked: Pick<PickedOption, "group" | "name">[]): Matched {
  const ids: number[] = [];
  const lost: string[] = [];
  for (const p of picked) {
    const o = item.groups.find((g) => g.name === p.group)?.options.find((x) => x.name === p.name);
    if (o && !o.soldOut) ids.push(o.id);
    else lost.push(p.name);
  }
  const open = item.groups.some((g) => !g.multi && !g.options.some((o) => ids.includes(o.id)));
  return { ids, lost, ok: lost.length === 0 && !open };
}

export function unitPrice(d: Kind, i: MenuItem) {
  const extra = i.groups.flatMap((g) => g.options).reduce((x, o) => x + (d.optionIds.includes(o.id) ? o.price : 0), 0);
  return i.price + extra + (d.parcel ? i.parcelExtra : 0);
}

// a sent line counts samosas, the menu counts plates of four
export const servings = (l: Pick<Line, "pieces">, qty: number) => (l.pieces ? Math.ceil(qty / l.pieces) : qty);

// puts a whole earlier round into the draft. whatever can't go in untouched is skipped and named
export function repeatInto(cur: Draft[], lines: Line[], items: ReadonlyMap<number, MenuItem>, mkId: () => string, frozen?: ReadonlySet<string>) {
  let draft = cur;
  let added = 0;
  const skipped: string[] = [];
  for (const l of lines) {
    const qty = servings(l, l.qty + l.unused - l.pendingCancel);
    if (l.status === "cancelled" || qty < 1) continue;
    const item = l.itemId ? items.get(l.itemId) : undefined;
    if (!item || itemOut(item)) {
      skipped.push(l.name);
      continue;
    }
    const m = matchOptions(item, l.options);
    if (!m.ok) {
      skipped.push(m.lost.length ? `${l.name} (${m.lost.join("၊ ")})` : l.name);
      continue;
    }
    draft = addLine(draft, { itemId: item.id, optionIds: m.ids, note: l.note ?? "", parcel: l.parcel, qty }, mkId, undefined, frozen);
    added += qty;
  }
  return { draft, added, skipped };
}

type Saved = { at: number | null; lines: Draft[] };

function clean(x: unknown): Draft | null {
  if (!x || typeof x !== "object") return null;
  const d = x as Record<string, unknown>;
  if (typeof d.id !== "string" || !Number.isInteger(d.itemId) || !Number.isInteger(d.qty) || (d.qty as number) < 1) return null;
  if (!Array.isArray(d.optionIds) || !d.optionIds.every((n) => Number.isInteger(n))) return null;
  // drafts saved before parcel existed have no flag, treat those as dine in
  return {
    id: d.id,
    itemId: d.itemId as number,
    qty: clampQty(d.qty as number),
    optionIds: d.optionIds as number[],
    note: typeof d.note === "string" ? d.note : "",
    parcel: !!d.parcel,
  };
}

// throws on text that isn't json, the caller decides what to say about it
export function parseSaved(raw: string | null): Saved {
  if (raw === null) return { at: null, lines: [] };
  const v = JSON.parse(raw) as unknown;
  // the first version stored a bare array with no time on it
  const [at, list] = Array.isArray(v) ? [null, v] : [(v as { at?: unknown })?.at, (v as { lines?: unknown })?.lines];
  return {
    at: typeof at === "number" ? at : null,
    lines: Array.isArray(list) ? list.map(clean).filter((d): d is Draft => d !== null) : [],
  };
}

export function stringifySaved(lines: Draft[], now: number) {
  return JSON.stringify({ at: now, lines });
}

type Store = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

// drops drafts nobody has touched for a day. old ones with no time get stamped now, so they age out too
export function sweepDrafts(store: Store, now: number) {
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k?.startsWith(DRAFT_PREFIX)) keys.push(k);
  }
  const removed: string[] = [];
  for (const k of keys) {
    let saved: Saved | null = null;
    try {
      saved = parseSaved(store.getItem(k));
    } catch {
      // unreadable, nothing in it could ever be sent
    }
    if (!saved || saved.lines.length === 0 || (saved.at !== null && now - saved.at > DRAFT_MAX_AGE)) {
      store.removeItem(k);
      removed.push(k);
    } else if (saved.at === null) {
      store.setItem(k, stringifySaved(saved.lines, now));
    }
  }
  return removed;
}
