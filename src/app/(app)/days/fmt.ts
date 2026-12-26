import { ActError } from "@/lib/live";

const tz = "Asia/Yangon";

export const timeOf = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false });

const weekdays = ["တနင်္ဂနွေ", "တနင်္လာ", "အင်္ဂါ", "ဗုဒ္ဓဟူး", "ကြာသပတေး", "သောကြာ", "စနေ"];

// a shop day id is its 5am start, which is the same calendar date on the yangon clock
export function dateOf(ms: number) {
  const day = new Date(ms + 6.5 * 3600_000).getUTCDay();
  const date = new Date(ms).toLocaleDateString("en-GB", { timeZone: tz, day: "numeric", month: "numeric" });
  return `${weekdays[day]} ${date}`;
}

// how long something usually takes
export function took(ms: number | null) {
  if (ms === null) return "-";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} စက္ကန့်`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} မိနစ်` : `${Math.floor(m / 60)} နာရီ${m % 60 ? ` ${m % 60} မိနစ်` : ""}`;
}

export function overShort(n: number) {
  if (n === 0) return "အကွက်တိပဲ";
  return n > 0 ? "ပိုနေတယ်" : "လိုနေတယ်";
}

export function dayError(e: unknown) {
  const code = e instanceof ActError ? e.code : "";
  if (code === "day_closed") return "ဒီနေ့ ပိတ်ပြီးသွားပြီ";
  if (code === "bad_amount") return "ဂဏန်း မှားနေတယ်";
  if (code === "bad_note") return "ဘာအတွက်လဲ ရေးပေးပါ";
  if (code === "no_move" || code === "not_closed") return "ဒါ မရှိတော့ဘူး";
  if (code === "too_late") return "အံဆွဲကို ပြန်သုံးပြီးသွားလို့ အဲဒီနေ့ကို ပိတ်လို့ မရတော့ဘူး";
  if (code === "cash_today") return "ဒီနေ့ အံဆွဲထဲ ငွေဝင်ငွေထွက် ရှိသွားပြီမို့ အဲဒီနေ့အတွက် ငွေရေလို့ မရတော့ဘူး";
  if (code === "too_old") return "ဒီနေ့ကိုပဲ ပြန်ဖွင့်လို့ ရတယ်";
  return "မသွားဘူး။ ပြန်နှိပ်ပါ";
}
