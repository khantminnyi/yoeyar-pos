// load a whole menu from a text file into a fresh shop.db, so nobody types 60 items on a tablet.
//   node scripts/menu.mjs menu.txt [data/shop.db]
//   node scripts/menu.mjs menu.txt --check      just read the file and print what it understood
//
// the file:
//   == ခေါက်ဆွဲ၊ ထမင်း food          a category, food or drink, or self if the waiter takes it without a counter
//   ရှမ်းခေါက်ဆွဲ 1800 * parcel 200    name, price, * = popular, parcel N = extra for takeaway
//     ခေါက်ဆွဲ: ဆန်ခေါက်ဆွဲ | ဂျုံခေါက်ဆွဲ 200     indented = a question, pick one. price after a choice is extra
//     အပို+: ကြက်ဥ 500 | အသား 800                   name+ = can pick several
//     အချိုအဆိမ့်: *ပုံမှန် | ပေါ့ဆိမ့် | ချိုဆိမ့်    * on a choice = the usual one, hidden on tickets
// lines starting with # are skipped
// prices can be 1500, 1,500 or ၁၅၀၀

import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";

const [file, second] = process.argv.slice(2);
if (!file) {
  console.log("usage: node scripts/menu.mjs menu.txt [data/shop.db | --check]");
  process.exit(1);
}

const NUM = "(?:[0-9၀-၉]{1,3}(?:,[0-9၀-၉]{3})+|[0-9၀-၉]+)";
const toNumber = (s) => Number([...s.replaceAll(",", "")].map((c) => (c >= "၀" && c <= "၉" ? c.charCodeAt(0) - 0x1040 : c)).join(""));

function parse(text) {
  const cats = [];
  const fail = (n, why) => {
    throw new Error(`line ${n}: ${why}`);
  };
  text.replace(/^\uFEFF/, "").split(/\r?\n/).forEach((raw, i) => {
    const n = i + 1;
    if (!raw.trim() || raw.trim().startsWith("#")) return;
    const cat = raw.match(/^==\s*(.+?)\s+(food|drink|self)\s*$/);
    if (cat) return cats.push({ name: cat[1], station: cat[2], items: [] });
    const c = cats.at(-1);
    if (!c) fail(n, "needs a == category line first");

    if (/^\s/.test(raw)) {
      const it = c.items.at(-1);
      if (!it) fail(n, "a question with no item above it");
      const g = raw.trim().match(/^(.+?)(\+?):\s*(.+)$/);
      if (!g) fail(n, "a question looks like  name: a | b | c");
      const options = g[3].split("|").map((o) => {
        const m = o.trim().match(new RegExp(`^(\\*?)(.+?)(?:\\s+(-?${NUM}))?$`));
        if (!m) fail(n, `can't read choice "${o.trim()}"`);
        return { name: m[2].trim(), price: m[3] ? toNumber(m[3]) : 0, isDefault: m[1] === "*" };
      });
      const multi = g[2] === "+";
      if (!multi && options.filter((o) => o.isDefault).length > 1) fail(n, "pick-one question with two usual choices");
      it.groups.push({ name: g[1].trim(), multi, options });
      return;
    }

    const m = raw.trim().match(new RegExp(`^(.+?)\\s+(${NUM})(\\s+\\*)?(?:\\s+parcel\\s+(${NUM}))?$`));
    if (!m) fail(n, "an item looks like  name 1500  (then optional *, parcel 200)");
    c.items.push({ name: m[1], line: n, price: toNumber(m[2]), popular: !!m[3], parcel: m[4] ? toNumber(m[4]) : 0, groups: [] });
  });
  return cats;
}

let cats;
try {
  cats = parse(fs.readFileSync(file, "utf8"));
} catch (e) {
  console.log(e.message);
  process.exit(1);
}
const count = cats.reduce((s, c) => s + c.items.length, 0);

// same name twice in a category is allowed, but it is usually a slip
for (const c of cats) {
  const seen = new Map();
  for (const it of c.items) {
    const key = it.name.replace(/\s+/g, " ").toLowerCase();
    if (seen.has(key)) console.log(`warning: "${it.name}" is in ${c.name} twice (lines ${seen.get(key)} and ${it.line})`);
    else seen.set(key, it.line);
  }
}

if (second === "--check") {
  for (const c of cats) {
    console.log(`\n${c.name} (${c.station})`);
    for (const it of c.items) {
      console.log(`  ${it.name}  ${it.price}${it.popular ? "  *" : ""}${it.parcel ? `  parcel +${it.parcel}` : ""}`);
      for (const g of it.groups)
        console.log(`      ${g.name}${g.multi ? " (several)" : ""}: ${g.options.map((o) => `${o.isDefault ? "*" : ""}${o.name}${o.price ? ` ${o.price > 0 ? "+" : ""}${o.price}` : ""}`).join(", ")}`);
    }
  }
  console.log(`\n${cats.length} categories, ${count} items`);
  process.exit(0);
}

const dbFile = second ?? "data/shop.db";
if (!fs.existsSync(dbFile)) {
  console.log(`${dbFile} doesn't exist yet. start the app once so it makes it, then run this again`);
  process.exit(1);
}
const d = new DatabaseSync(dbFile);
d.exec("pragma foreign_keys = on; pragma busy_timeout = 3000;");

// old orders point at the old items, so once the shop has been used, edit in the owner screen instead
const orders = d.prepare("select count(*) c from lines").get().c;
if (orders > 0) {
  console.log(`this db already has ${orders} order lines. only run this on a fresh one`);
  process.exit(1);
}

d.exec("begin immediate");
try {
  d.exec(`delete from options; delete from option_groups; delete from quick_notes where item_id is not null;
          delete from items; delete from categories;`);
  const addCat = d.prepare("insert into categories (name, station, self, sort) values (?, ?, ?, ?)");
  const addItem = d.prepare("insert into items (category_id, name, price, popular, sort, parcel_extra) values (?, ?, ?, ?, ?, ?)");
  const addGroup = d.prepare("insert into option_groups (item_id, name, multi, sort) values (?, ?, ?, ?)");
  const addOpt = d.prepare("insert into options (group_id, name, price, is_default, sort) values (?, ?, ?, ?, ?)");
  cats.forEach((c, ci) => {
    const catId = Number(addCat.run(c.name, c.station === "self" ? "food" : c.station, c.station === "self" ? 1 : 0, ci).lastInsertRowid);
    c.items.forEach((it, ii) => {
      const itemId = Number(addItem.run(catId, it.name, it.price, it.popular ? 1 : 0, ii, it.parcel).lastInsertRowid);
      it.groups.forEach((g, gi) => {
        const groupId = Number(addGroup.run(itemId, g.name, g.multi ? 1 : 0, gi).lastInsertRowid);
        g.options.forEach((o, oi) => addOpt.run(groupId, o.name, o.price, o.isDefault ? 1 : 0, oi));
      });
    });
  });
  d.exec("commit");
} catch (e) {
  d.exec("rollback");
  throw e;
}
console.log(`done: ${cats.length} categories, ${count} items. reload the tablets to see it`);
