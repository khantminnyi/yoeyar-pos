import type { Line } from "./views";

export const lineKey = (l: Line) => JSON.stringify([l.itemId, l.name, l.options, l.parcel, l.unitPrice]);

// a line that was served and fully taken off has qty 0 but still belongs on the bill, struck through
const shownOff = (l: Line) => l.status === "served" && (l.takenOff ?? 0) > 0;

// same thing ordered in two rounds shows as one row, the way a paper bill would
export function groupLines(lines: Line[]) {
  const out = new Map<string, Line>();
  for (const l of lines) {
    if (l.status === "cancelled" || (l.qty <= 0 && !shownOff(l))) continue;
    const key = lineKey(l);
    const had = out.get(key);
    const off = shownOff(l) ? (l.takenOff ?? 0) : 0;
    out.set(key, had ? { ...had, qty: had.qty + l.qty, takenOff: (had.takenOff ?? 0) + off, offWhy: had.offWhy ?? l.offWhy } : { ...l, note: null, takenOff: off });
  }
  return [...out.values()];
}

const YANGON = 6.5 * 3600_000;
const two = (n: number) => String(n).padStart(2, "0");

// the tablet's own clock and timezone can be anything, the shop is always Yangon
export function yangonTime(t: number) {
  const x = new Date(t + YANGON);
  return `${two(x.getUTCHours())}:${two(x.getUTCMinutes())}`;
}

export function yangonDate(t: number) {
  const x = new Date(t + YANGON);
  return `${two(x.getUTCDate())}/${two(x.getUTCMonth() + 1)}/${x.getUTCFullYear()}`;
}
