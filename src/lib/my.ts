export function kyat(n: number) {
  return n.toLocaleString("en-US");
}

// 12:40 style under an hour, after that "1 နာရီ 5 မိနစ်" so it can't be read as a clock time
export function clock(since: number, now: number) {
  const s = Math.max(0, Math.floor((now - since) / 1000));
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}:${String(s % 60).padStart(2, "0")}`;
  return `${Math.floor(m / 60)} နာရီ ${m % 60} မိနစ်`;
}

const YANGON = 6.5 * 3600_000;

// the shop day starts at 5am Yangon time
export function dayStart(now = Date.now()) {
  const local = now + YANGON - 5 * 3600_000;
  return local - (local % 86400_000) - YANGON + 5 * 3600_000;
}

export function minutes(since: number, now: number) {
  return Math.max(0, Math.floor((now - since) / 60000));
}

// how long something has waited, for pills and cards. food left over from yesterday shouldn't read 1400 minutes
export function waited(since: number, now: number) {
  const m = minutes(since, now);
  if (m < 60) return `${m} မိနစ်`;
  if (m < 24 * 60) return `${Math.floor(m / 60)} နာရီ`;
  return `${Math.floor(m / 1440)} ရက်`;
}

// like waited but keeps the minutes, "1 hour" says too little about a table
export function sat(since: number, now: number) {
  const m = minutes(since, now);
  if (m < 60 || m >= 24 * 60) return waited(since, now);
  return `${Math.floor(m / 60)} နာရီ${m % 60 ? ` ${m % 60} မိနစ်` : ""}`;
}

export function tableName(label: string, kind: "table" | "takeaway") {
  return kind === "takeaway" ? `ပါဆယ် ${label}` : `စားပွဲ ${label}`;
}

// how long before something counts as late, in minutes
export const LATE = { slow: 5, kitchen: 10, ready: 3 };

// how worried to be about something the counter hasn't finished
export function wait(since: number, now: number): "ok" | "slow" | "late" {
  const m = minutes(since, now);
  return m >= LATE.kitchen ? "late" : m >= LATE.slow ? "slow" : "ok";
}

export const roleName: Record<string, string> = {
  waiter: "စားပွဲထိုး",
  food: "မီးဖိုချောင်",
  drink: "လက်ဖက်ရည် ကောင်တာ",
  cashier: "ငွေကိုင်",
  owner: "ဆိုင်ရှင်",
};

export const stationName = { food: "မီးဖိုချောင်", drink: "လက်ဖက်ရည် ကောင်တာ", self: "စားပွဲထိုး ကိုယ်တိုင်ယူ" };

// a table is yours if the owner gave it to you or you opened it. two people can share one
export const isMine = (t: { staffIds: number[]; waiterId: number | null }, id: number) => t.waiterId === id || t.staffIds.includes(id);

// a burmese keyboard types ၁၅၀၀
export const digits = (s: string, max = 8) =>
  s
    .replace(/[၀-၉]/g, (c) => String(c.charCodeAt(0) - 0x1040))
    .replace(/\D/g, "")
    .slice(0, max);
