"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { useFeedback } from "@/components/toast";
import { act, useLive } from "@/lib/live";
import type { Menu, MenuItem } from "@/lib/views";

const anyOut = (i: MenuItem) => i.soldOut || i.groups.some((g) => g.options.some((o) => o.soldOut));

export function SoldOut({ station, onClose }: { station: "food" | "drink"; onClose: () => void }) {
  const { data } = useLive<Menu>("/api/view?v=menu");
  const { toast } = useFeedback();
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<number | "out" | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());

  const all = data?.items.filter((i) => i.station === station) ?? [];
  const cats = data?.categories.filter((c) => c.station === station && all.some((i) => i.categoryId === c.id)) ?? [];
  const outCount = all.filter(anyOut).length;
  const q = query.trim().toLowerCase();
  const items = all.filter(
    (i) =>
      (cat === null || (cat === "out" ? anyOut(i) : i.categoryId === cat)) &&
      (!q || i.name.toLowerCase().includes(q) || i.groups.some((g) => g.options.some((o) => o.name.toLowerCase().includes(q)))),
  );

  // a second tap while the first is still on its way would flip it straight back
  async function flip(key: string, body: Parameters<typeof act>[0], name: string, out: boolean) {
    if (busy.has(key)) return;
    setBusy((b) => new Set(b).add(key));
    try {
      await act(body);
      toast(out ? `${name} ကုန်ပြီ` : `${name} ပြန်ရှိပြီ`, { icon: out ? "ban" : "checkCircle", sound: null });
    } catch {
      toast("မသွားဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
    } finally {
      setBusy((b) => {
        const n = new Set(b);
        n.delete(key);
        return n;
      });
    }
  }

  const chip = (on: boolean) =>
    `flex min-h-12 items-center gap-1.5 rounded border-2 px-3 font-semibold whitespace-nowrap ${on ? "border-ink bg-ink text-white" : "border-line2 bg-white"}`;

  const top = (
    <div className="space-y-2.5">
      <div className="flex min-h-12 items-center gap-2 rounded border-2 border-line2 bg-white px-3 focus-within:border-ink">
        <Icon name="list" size={20} className="shrink-0 text-mut" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="နာမည်နဲ့ ရှာမယ်"
          className="min-h-12 min-w-0 flex-1 bg-transparent outline-none"
        />
        {query && (
          <button onClick={() => setQuery("")} className="-mr-2 flex h-12 w-12 shrink-0 items-center justify-center rounded bg-canvas" aria-label="စာ ဖျက်မယ်">
            <Icon name="x" size={18} />
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setCat(null)} className={chip(cat === null)}>
          အားလုံး
        </button>
        <button onClick={() => setCat("out")} className={chip(cat === "out")}>
          <Icon name="ban" size={16} />
          ကုန်နေတာ
          <span className="num">{outCount}</span>
        </button>
        {cats.map((c) => (
          <button key={c.id} onClick={() => setCat(c.id)} className={chip(cat === c.id)}>
            {c.name}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <Sheet title="ကုန်တာ မှတ်မယ်" onClose={onClose} width={900} top={top} high>
      <p className="mb-3 text-mut">
        ကုန်တဲ့ဟာကို နှိပ်ပါ၊ စားပွဲထိုးတွေ မှာလို့ မရတော့ဘူး။ ပြန်ရှိလာရင် ထပ်နှိပ်ပါ။ မနက် 5 နာရီဆို အားလုံး အလိုလို ပြန်ရှိမယ်
      </p>
      {data && items.length === 0 && <p className="py-6 text-center text-mut">မတွေ့ဘူး</p>}
      <div className="divide-y divide-line">
        {items.map((i) => (
          <div key={i.id} className="flex flex-wrap items-center gap-2 py-2">
            <button
              disabled={busy.has(`i${i.id}`)}
              onClick={() => flip(`i${i.id}`, { type: "soldOut", itemId: i.id, soldOut: !i.soldOut }, i.name, !i.soldOut)}
              className={`${chip(i.soldOut)} min-w-44 justify-between text-lg disabled:opacity-60`}
            >
              <span className={i.soldOut ? "line-through" : ""}>{i.name}</span>
              <span className="flex items-center gap-1 text-[15px]">
                {i.soldOut && <Icon name="ban" size={16} />}
                {i.soldOut ? "ကုန်ပြီ" : "ရှိတယ်"}
              </span>
            </button>
            {!i.soldOut &&
              i.groups.flatMap((g) =>
                g.options.map((o) => (
                  <button
                    key={o.id}
                    disabled={busy.has(`o${o.id}`)}
                    onClick={() => flip(`o${o.id}`, { type: "optionSoldOut", optionId: o.id, soldOut: !o.soldOut }, `${i.name} (${o.name})`, !o.soldOut)}
                    className={`${chip(o.soldOut)} min-w-12 justify-center disabled:opacity-60`}
                  >
                    {o.soldOut && <Icon name="ban" size={16} />}
                    <span className={o.soldOut ? "line-through" : ""}>{o.name}</span>
                  </button>
                )),
              )}
          </div>
        ))}
      </div>
    </Sheet>
  );
}
