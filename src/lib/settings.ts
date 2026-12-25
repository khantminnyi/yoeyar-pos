import { tx, type DB } from "./db";
import { textLimits, type Settings } from "./settings-shape";
import { ShopError } from "./shop";

const defaults: Settings = {
  shopName: "ရိုးရာ",
  address: "",
  phone: "",
  thanks: "ကျေးဇူးတင်ပါတယ်",
  paperMm: 80,
  payNote: "",
  cashNotes: true,
};

export function getSettings(d: DB): Settings {
  const rows = d.prepare("select key, value from settings").all() as { key: string; value: string }[];
  const stored = new Map(rows.map((r) => [r.key, r.value]));
  const text = (k: keyof typeof textLimits) => stored.get(k) ?? defaults[k];
  return {
    shopName: text("shopName"),
    address: text("address"),
    phone: text("phone"),
    thanks: text("thanks"),
    paperMm: stored.get("paperMm") === "58" ? 58 : 80,
    payNote: text("payNote"),
    cashNotes: stored.get("cashNotes") !== "0",
  };
}

// only the keys that are sent get changed. anything wrong rejects the whole save
export function saveSettings(d: DB, patch: unknown) {
  if (typeof patch !== "object" || patch === null || Array.isArray(patch)) throw new ShopError("bad_setting", "not an object");
  const todo: [string, string][] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (k === "paperMm") {
      if (v !== 58 && v !== 80) throw new ShopError("bad_paper", "paper is 58 or 80");
      todo.push([k, String(v)]);
    } else if (k === "cashNotes") {
      if (typeof v !== "boolean") throw new ShopError("bad_setting", k);
      todo.push([k, v ? "1" : "0"]);
    } else if (k in textLimits) {
      if (typeof v !== "string") throw new ShopError("bad_setting", k);
      const t = v.trim();
      if (t.length > textLimits[k as keyof typeof textLimits]) throw new ShopError("too_long", k);
      if (k === "shopName" && !t) throw new ShopError("no_name", "shop name is empty");
      todo.push([k, t]);
    } else {
      throw new ShopError("bad_setting", k);
    }
  }
  const put = d.prepare("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value");
  tx(d, () => {
    for (const [k, v] of todo) put.run(k, v);
  });
}
