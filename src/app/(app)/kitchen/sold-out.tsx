"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { useFeedback } from "@/components/toast";
import { act, useLive } from "@/lib/live";
import { digits } from "@/lib/my";
import type { Mark } from "@/lib/shop";
import type { Menu, MenuItem } from "@/lib/views";

const marked = (i: MenuItem) => i.soldOut || i.slow > 0 || i.groups.some((g) => g.options.some((o) => o.soldOut));
const MINUTES = [10, 15, 20, 30, 45, 60];

// tick as many as you like, then say once what's up with them
export function SoldOut({ station, onClose }: { station: "food" | "drink"; onClose: () => void }) {
  const { data } = useLive<Menu>("/api/view?v=menu");
  const { toast } = useFeedback();
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<number | "marked" | null>(null);
  // "i5" a dish, "o7" one of its choices
  const [ticked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [other, setOther] = useState("");

  const all = data?.items.filter((i) => i.counter === station) ?? [];
  // one the owner hides or moves meanwhile drops out, or the whole lot would be refused
  const live = new Set(all.flatMap((i) => [`i${i.id}`, ...i.groups.flatMap((g) => g.options.map((o) => `o${o.id}`))]));
  const picked = new Set([...ticked].filter((k) => live.has(k)));
  const cats = data?.categories.filter((c) => all.some((i) => i.categoryId === c.id)) ?? [];
  const q = query.trim().toLowerCase();
  const items = all.filter(
    (i) =>
      (cat === null || (cat === "marked" ? marked(i) : i.categoryId === cat)) &&
      (!q || i.name.toLowerCase().includes(q) || i.groups.some((g) => g.options.some((o) => o.name.toLowerCase().includes(q)))),
  );
  const ids = (kind: string) => [...picked].filter((k) => k[0] === kind).map((k) => Number(k.slice(1)));
  const choices = ids("o").length > 0;
  // in the marked list that includes the choices that ran out, not just the dishes
  const shownKeys = items.flatMap((i) => [
    ...(cat !== "marked" || i.soldOut || i.slow ? [`i${i.id}`] : []),
    ...(cat === "marked" ? i.groups.flatMap((g) => g.options.filter((o) => o.soldOut).map((o) => `o${o.id}`)) : []),
  ]);
  const allShown = shownKeys.length > 0 && shownKeys.every((k) => picked.has(k));

  function toggle(keys: string[], on: boolean) {
    setPicked((cur) => {
      const n = new Set(cur);
      for (const k of keys) if (on) n.add(k);
        else n.delete(k);
      return n;
    });
  }

  async function mark(as: Mark) {
    if (busy || !picked.size) return;
    setBusy(true);
    const sent = [...picked];
    const n = sent.length;
    try {
      const { skipped } = await act<{ skipped: number }>({ type: "mark", itemIds: ids("i"), optionIds: ids("o"), as });
      // more may have been ticked while it was on its way
      toggle(sent, false);
      if (as === "ok") toast(`${n} ခု ပုံမှန် ပြန်ရပြီ`, { icon: "checkCircle", sound: null });
      else if (as === "out") toast(`${n} ခု ကုန်ပြီ`, { icon: "ban", sound: null });
      else {
        if (n > skipped) toast(`အမယ် ${n - skipped} ခု၊ ${as.slow} မိနစ် ကြာမယ်`, { icon: "clock", sound: null });
        if (skipped) toast(`ကုန်တာ ${skipped} ခု မပါဘူး။ ပြန်ရှိလာရင် "ပုံမှန် ပြန်ရပြီ" အရင်နှိပ်ပါ`, { kind: "alert" });
      }
    } catch {
      toast("မသွားဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
    } finally {
      setBusy(false);
    }
  }

  const chip = (on: boolean) =>
    `flex min-h-12 items-center gap-1.5 rounded border-2 px-3 font-semibold whitespace-nowrap ${on ? "border-ink bg-ink text-white" : "border-line2 bg-white"}`;
  const tick = (on: boolean) => (on ? "ring-[3px] ring-brand" : "");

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
        <button onClick={() => setCat("marked")} className={chip(cat === "marked")}>
          မှတ်ထားတာ
          <span className="num">{all.filter(marked).length}</span>
        </button>
        {cats.map((c) => (
          <button key={c.id} onClick={() => setCat(c.id)} className={chip(cat === c.id)}>
            {c.name}
          </button>
        ))}
      </div>
    </div>
  );

  const foot = (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto font-semibold">
          {picked.size ? (
            <>
              <span className="num">{picked.size}</span> ခု ရွေးထားတယ်
            </>
          ) : (
            <span className="text-mut">အပေါ်က အမယ်တွေ အရင်ရွေးပါ</span>
          )}
        </span>
        <button disabled={busy || !picked.size} onClick={() => mark("ok")} className={`${chip(false)} disabled:opacity-40`}>
          <Icon name="checkCircle" size={18} />
          ပုံမှန် ပြန်ရပြီ
        </button>
        <button disabled={busy || !picked.size} onClick={() => mark("out")} className={`${chip(true)} disabled:opacity-40`}>
          <Icon name="ban" size={18} />
          ကုန်ပြီ
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 font-semibold">
          <Icon name="clock" size={18} />
          ကြာမယ်
        </span>
        {MINUTES.map((m) => (
          <button key={m} disabled={busy || !picked.size || choices} onClick={() => mark({ slow: m })} className={`${chip(false)} disabled:opacity-40`}>
            <span className="num">{m}</span> မိနစ်
          </button>
        ))}
        <span className="flex">
          <input
            value={other}
            inputMode="numeric"
            placeholder="တခြား"
            aria-label="တခြား မိနစ်"
            onChange={(e) => setOther(digits(e.target.value, 3))}
            className="num min-h-12 w-20 rounded-l border-2 border-r-0 border-line2 px-2 text-center outline-none focus:border-ink"
          />
          <button
            disabled={busy || !picked.size || choices || !(Number(other) >= 1 && Number(other) <= 180)}
            onClick={() => mark({ slow: Number(other) }).then(() => setOther(""))}
            className={`${chip(false)} rounded-l-none disabled:opacity-40`}
          >
            <Icon name="check" size={18} />
            မိနစ်
          </button>
        </span>
      </div>
      {choices && <p className="text-[15px] text-mut">ရွေးစရာ တစ်ခုချင်းကို ကြာမယ်လို့ မှတ်လို့ မရဘူး။ အမယ်ကိုပဲ ရွေးပါ</p>}
    </div>
  );

  return (
    <Sheet title="ကုန်တာ၊ ကြာတာ မှတ်မယ်" onClose={onClose} width={900} top={top} foot={foot} high>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 basis-64 text-mut">ကုန်ရင် မှာလို့ မရတော့ဘူး။ ကြာမယ်ဆိုရင် မှာလို့ရတယ်၊ စားပွဲထိုးက ဘယ်လောက်ကြာမလဲ မြင်ရမယ်။ မနက် 5 နာရီဆို အားလုံး ပုံမှန် ပြန်ဖြစ်မယ်</p>
        {items.length > 0 && (
          <button onClick={() => toggle(shownKeys, !allShown)} className={chip(false)}>
            <Icon name={allShown ? "x" : "checks"} size={18} />
            {allShown ? "ရွေးတာ ဖြုတ်မယ်" : "အကုန် ရွေးမယ်"}
          </button>
        )}
      </div>
      {data && items.length === 0 && <p className="py-6 text-center text-mut">မတွေ့ဘူး</p>}
      <div className="divide-y divide-line">
        {items.map((i) => {
          const on = picked.has(`i${i.id}`);
          return (
            <div key={i.id} className="flex flex-wrap items-center gap-2.5 py-2.5">
              <button aria-pressed={on} onClick={() => toggle([`i${i.id}`], !on)} className={`${chip(i.soldOut)} ${tick(on)} min-w-44 justify-between text-lg`}>
                <span className="flex items-center gap-1.5">
                  {on && <Icon name="check" size={18} />}
                  <span className={i.soldOut ? "line-through" : ""}>{i.name}</span>
                </span>
                {(i.soldOut || i.slow > 0) && (
                  <span className="flex items-center gap-1 text-[15px]">
                    <Icon name={i.soldOut ? "ban" : "clock"} size={16} />
                    {i.soldOut ? "ကုန်ပြီ" : `${i.slow} မိနစ်`}
                  </span>
                )}
              </button>
              {!i.soldOut &&
                i.groups.flatMap((g) =>
                  g.options.map((o) => {
                    const k = `o${o.id}`;
                    return (
                      <button key={o.id} aria-pressed={picked.has(k)} onClick={() => toggle([k], !picked.has(k))} className={`${chip(o.soldOut)} ${tick(picked.has(k))} min-w-12 justify-center`}>
                        {picked.has(k) ? <Icon name="check" size={16} /> : o.soldOut && <Icon name="ban" size={16} />}
                        <span className={o.soldOut ? "line-through" : ""}>{o.name}</span>
                      </button>
                    );
                  }),
                )}
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}
