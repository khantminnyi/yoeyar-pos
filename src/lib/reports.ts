import fs from "node:fs";
import path from "node:path";
import { cell, DAY, ITEMS_ALL, topItems, ymd } from "./days";
import type { DB } from "./db";
import { compare, log, periodOf, type Unit } from "./stock";

const sheet = (rows: (string | number)[][]) => "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

const sumHead = ["ရောင်းရငွေ", "ဝယ်တာ", "တခြား စရိတ်", "ကျန်ငွေ", "ဘီလ်"];
const compared = (d: DB, unit: Unit, now: number, n?: number) =>
  sheet([
    ["ရက်စွဲ", ...sumHead],
    ...compare(d, unit, now, n).map((p) => [unit === "month" ? ymd(p.from).slice(0, 7) : ymd(p.from), p.sold, p.bought, p.other, p.left, p.bills]),
  ]);

const kinds = { buy: "ဝယ်တာ", use: "ထုတ်သုံးတာ", fix: "ရေတွက်ပြီး ပြင်တာ" };

// what someone without the app can open: one row a day, week and month, and a file of dishes and stock for each month
export function reports(d: DB, now: number) {
  const out: Record<string, string> = {
    "days.csv": compared(d, "day", now, 92),
    "weeks.csv": compared(d, "week", now, 53),
    "months.csv": compared(d, "month", now),
  };
  const month = periodOf("month", now);
  // last month too, its final evening came after its last copy
  for (const m of [month, periodOf("month", month.from - DAY)]) {
    const tag = ymd(m.from).slice(0, 7);
    const dishes = topItems(d, m.from, m.to, ITEMS_ALL);
    if (dishes.length) out[`dishes-${tag}.csv`] = sheet([["အမယ်", "အရေအတွက်", "ရောင်းရငွေ"], ...dishes.map((x) => [x.name, x.qty, x.money])]);
    const { moves, costs } = log(d, m.from, m.to);
    if (moves.length || costs.length)
      out[`stock-${tag}.csv`] = sheet([
        ["ရက်စွဲ", "ဘာလဲ", "ပစ္စည်း", "အရေအတွက်", "ယူနစ်", "ကုန်ကျငွေ"],
        ...moves.map((x) => [ymd(x.day), kinds[x.kind], x.name, x.qty, x.unit, x.kind === "buy" ? x.cost : ""]),
        ...costs.map((x) => [ymd(x.day), "တခြား စရိတ်", x.name, "", "", x.amount]),
      ]);
  }
  return out;
}

export function writeReports(d: DB, dir: string, now = Date.now()) {
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, body] of Object.entries(reports(d, now))) {
    const file = path.join(dir, name);
    try {
      // drive uploads a file again whenever it's written
      if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === body) continue;
      fs.writeFileSync(`${file}.part`, body);
      fs.renameSync(`${file}.part`, file);
    } catch (e) {
      // open in excel right now, the next backup gets it
      fs.rmSync(`${file}.part`, { force: true });
      console.error(`report ${name} not written:`, e instanceof Error ? e.message : e);
    }
  }
}
