import { randomInt } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { tx, type DB } from "./db";

// sample data so the screens have something on them. real menu and real
// staff pins go in through the admin screen, never in this file.

const sweetness = ["ပုံမှန်", "ပေါ့ဆိမ့်", "ချိုဆိမ့်", "ကျဆိမ့်", "ကျပေါ့", "ချိုကျ"];

const menu: {
  cat: string;
  station: "food" | "drink";
  items: { name: string; price: number; popular?: boolean; tea?: boolean; coldable?: boolean; parcel?: number; noodle?: string[]; extras?: [string, number][] }[];
}[] = [
  {
    cat: "လက်ဖက်ရည်",
    station: "drink",
    items: [
      { name: "လက်ဖက်ရည်", price: 800, popular: true, tea: true, coldable: true, parcel: 200 },
      { name: "ရေနွေးကြမ်း", price: 200, popular: true },
      { name: "နွားနို့", price: 1000, coldable: true },
      { name: "ကော်ဖီ", price: 1000, popular: true, tea: true, coldable: true, parcel: 200 },
      { name: "အိုဗာတင်း", price: 1200, coldable: true },
    ],
  },
  {
    cat: "အအေး",
    station: "drink",
    items: [
      { name: "သံပုရာရည်", price: 1200 },
      { name: "ဖာလူဒါ", price: 2000 },
      { name: "ရေသန့်", price: 500 },
    ],
  },
  {
    cat: "ခေါက်ဆွဲ၊ ထမင်း",
    station: "food",
    items: [
      { name: "မုန့်ဟင်းခါး", price: 1500, popular: true, extras: [["အီကြာကွေးနဲ့", 300], ["ဘဲဥနဲ့", 500]] },
      { name: "ရှမ်းခေါက်ဆွဲ", price: 1800, popular: true, noodle: ["ဆန်ခေါက်ဆွဲ", "ဂျုံခေါက်ဆွဲ"], extras: [["ဘဲဥနဲ့", 500]] },
      { name: "အုန်းနို့ခေါက်ဆွဲ", price: 2000, extras: [["ဘဲဥနဲ့", 500]] },
      { name: "ထမင်းကြော်", price: 2000, popular: true, extras: [["ကြက်ဥကြော်နဲ့", 500]] },
      { name: "နန်းကြီးသုပ်", price: 1800 },
      { name: "ကြာဇံကြော်", price: 2000 },
    ],
  },
  {
    cat: "မုန့်",
    station: "food",
    items: [
      { name: "ပလာတာ", price: 700, popular: true, extras: [["ကြက်ဥနဲ့", 500]] },
      { name: "နံပြား", price: 500, popular: true },
      { name: "ပဲပလာတာ", price: 1000 },
      { name: "စမူဆာ", price: 500 },
      { name: "အီကြာကွေး", price: 300 },
      { name: "လက်ဖက်သုပ်", price: 1500, popular: true },
    ],
  },
];

const notes: Record<"food" | "drink", string[]> = {
  food: ["အစပ်မပါ", "စပ်စပ်", "နံနံပင်မပါ", "ကြက်သွန်မပါ", "သီးသန့်ထုပ်"],
  drink: ["ရေခဲမပါ", "ရေခဲနည်းနည်း", "သကြားမပါ", "ပူပူ"],
};

// easy pins while developing. a real install gets random ones, printed once
// in the server log, and they get changed from the admin screen
const devPins = process.env.NODE_ENV !== "production";
const pin = (dev: string) => (devPins ? dev : String(randomInt(1000, 10000)));
const staff: [string, string, string][] = [
  ["ဆိုင်ရှင်", pin("0000"), "owner"],
  ["ကိုကို", pin("1234"), "cashier"],
  ["မြ", pin("1111"), "waiter"],
  ["သီရိ", pin("2222"), "waiter"],
  ["အောင်", pin("3333"), "food"],
  ["ဇော်", pin("4444"), "drink"],
];

// the console line scrolls away, so the pins also go in a file the owner can find
function writePins() {
  const file = path.join(process.cwd(), "data", "first-pins.txt");
  const lines = staff.map(([n, p]) => `${n} ${p}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, [...lines, "", "change these in the owner screen, then delete this file."].join("\n") + "\n");
  console.log(`first run, staff pins: ${lines.join(", ")} (also in ${file}, delete it after changing them)`);
}

export function seed(d: DB) {
  const has = d.prepare("select count(*) c from staff").get() as { c: number };
  if (has.c > 0) return false;

  tx(d, () => {
    const addStaff = d.prepare("insert into staff (name, pin, role, can_close) values (?, ?, ?, ?)");
    // the cashier takes the money so can close tables out of the box, the owner can change that
    for (const s of staff) addStaff.run(...s, s[2] === "cashier" ? 1 : 0);
    if (!devPins) writePins();

    const addTable = d.prepare("insert into tables (label, kind, sort) values (?, 'table', ?)");
    for (let i = 1; i <= 20; i++) addTable.run(String(i), i);

    const addCat = d.prepare("insert into categories (name, station, sort) values (?, ?, ?)");
    const addItem = d.prepare("insert into items (category_id, name, price, popular, sort, parcel_extra) values (?, ?, ?, ?, ?, ?)");
    const addGroup = d.prepare("insert into option_groups (item_id, name, multi, sort) values (?, ?, ?, ?)");
    const addOpt = d.prepare("insert into options (group_id, name, price, is_default, sort) values (?, ?, ?, ?, ?)");

    menu.forEach((c, ci) => {
      const catId = Number(addCat.run(c.cat, c.station, ci).lastInsertRowid);
      c.items.forEach((it, ii) => {
        const itemId = Number(addItem.run(catId, it.name, it.price, it.popular ? 1 : 0, ii, it.parcel ?? 0).lastInsertRowid);
        let gs = 0;
        if (it.noodle) {
          const g = Number(addGroup.run(itemId, "ခေါက်ဆွဲ", 0, gs++).lastInsertRowid);
          it.noodle.forEach((n, ni) => addOpt.run(g, n, 0, 0, ni));
        }
        if (it.tea) {
          const g = Number(addGroup.run(itemId, "အချိုအဆိမ့်", 0, gs++).lastInsertRowid);
          sweetness.forEach((s, si) => addOpt.run(g, s, 0, si === 0 ? 1 : 0, si));
        }
        if (it.coldable) {
          const g = Number(addGroup.run(itemId, "ပူ/အေး", 0, gs++).lastInsertRowid);
          addOpt.run(g, "ပူ", 0, 1, 0);
          addOpt.run(g, "အေး", 300, 0, 1);
        }
        if (it.extras) {
          const g = Number(addGroup.run(itemId, "အပို", 1, gs++).lastInsertRowid);
          it.extras.forEach(([n, p], ei) => addOpt.run(g, n, p, 0, ei));
        }
      });
    });

    const addNote = d.prepare("insert into quick_notes (station, text, sort) values (?, ?, ?)");
    for (const st of ["food", "drink"] as const) notes[st].forEach((t, i) => addNote.run(st, t, i));
  });
  return true;
}
