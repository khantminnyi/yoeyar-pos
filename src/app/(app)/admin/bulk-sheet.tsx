"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { useFeedback } from "@/components/toast";
import type { AdminView, Bulk } from "@/lib/admin";
import { ActError } from "@/lib/live";
import { kyat, stationName } from "@/lib/my";
import { AddonPrice } from "./group-card";
import { useBack } from "./guard";
import { Banner, box, btn, digits, errorText, field, pick, primary, send } from "./shared";

// tick the dishes, then set only what should change. anything left alone stays as each dish has it
export function BulkSheet({ data, startCat, onClose }: { data: AdminView; startCat: number | null; onClose: () => void }) {
  const { toast } = useFeedback();
  const [cat, setCat] = useState(startCat);
  const [q, setQ] = useState("");
  const [ticked, setTicked] = useState<ReadonlySet<number>>(new Set());
  const [set, setSet] = useState<Bulk>({});
  const [pieces, setPieces] = useState("4");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useBack(true, onClose);

  const needle = q.trim().toLowerCase();
  const list = data.items.filter((i) => (cat === null || i.categoryId === cat) && (!needle || i.name.toLowerCase().includes(needle)));
  const allOn = list.length > 0 && list.every((i) => ticked.has(i.id));
  const tick = (ids: number[], on: boolean) =>
    setTicked((cur) => {
      const n = new Set(cur);
      for (const id of ids) {
        if (on) n.add(id);
        else n.delete(id);
      }
      return n;
    });

  // undefined = leave it as it is
  function put<K extends keyof Bulk>(k: K, v: Bulk[K]) {
    setErr(null);
    setSet((cur) => {
      const n = { ...cur, [k]: v };
      if (v === undefined) delete n[k];
      return n;
    });
  }
  // tapping the chosen one again takes it back
  const choose = <K extends keyof Bulk>(k: K, v: Bulk[K]) => put(k, set[k] === v ? undefined : v);
  const onCount = set.pieces !== undefined && set.pieces > 0;
  const nothing = Object.keys(set).length === 0;

  async function go() {
    // an emptied box would read as 0 and switch it off on all of them
    if (onCount && Number(pieces) < 2) return setErr(errorText(new ActError("bad_pieces", null)));
    setBusy(true);
    setErr(null);
    try {
      const r = await send<{ done: number }>({ type: "bulk", itemIds: [...ticked], set: onCount ? { ...set, pieces: Number(pieces) } : set });
      toast(`${r.done} ခု ပြင်ပြီးပြီ`);
      onClose();
    } catch (e) {
      const item = e instanceof ActError ? (e.extra as { item?: string } | null)?.item : null;
      setErr(item ? `${item}: ${errorText(e)}။ ဘာမှ မပြင်ရသေးဘူး` : errorText(e));
      setBusy(false);
    }
  }

  const row = "flex flex-wrap items-center gap-2";
  const label = "mb-1 text-[14px] text-mut";
  const foot = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="font-semibold">
        <span className="num">{ticked.size}</span> ခု ရွေးထားတယ်
      </span>
      <button disabled={busy || !ticked.size || nothing} onClick={go} className={primary}>
        <Icon name="check" size={18} />
        ပြင်မယ်
      </button>
    </div>
  );

  return (
    <Sheet title="အများကြီး တစ်ခါတည်း ပြင်မယ်" onClose={onClose} width={1000} foot={foot} high>
      <Banner text={err} />
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-2">
          <div className={row}>
            <select value={cat ?? ""} onChange={(e) => setCat(e.target.value ? Number(e.target.value) : null)} className={`${box} min-w-0 flex-1`} aria-label="အမျိုးအစား">
              <option value="">အားလုံး</option>
              {data.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button onClick={() => tick(list.map((i) => i.id), !allOn)} className={btn}>
              <Icon name={allOn ? "x" : "checks"} size={16} />
              {allOn ? "ရွေးတာ ဖြုတ်မယ်" : "အကုန် ရွေးမယ်"}
            </button>
          </div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="နာမည်နဲ့ ရှာမယ်" className={field} />
          <div className="max-h-[46vh] divide-y divide-line overflow-y-auto rounded border border-line">
            {list.map((i) => {
              const on = ticked.has(i.id);
              return (
                <button key={i.id} aria-pressed={on} onClick={() => tick([i.id], !on)} className="flex min-h-12 w-full items-center gap-3 px-3 py-1.5 text-left">
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border ${pick(on)}`}>{on && <Icon name="check" size={14} />}</span>
                  <span className="min-w-0 flex-1">
                    <span className={`block font-semibold ${i.active ? "" : "text-mut"}`}>{i.name}</span>
                    <span className="block text-[13px] text-mut">
                      {stationName[i.station ?? data.categories.find((c) => c.id === i.categoryId)!.station]}
                      {i.pieces > 0 && ` · ${i.pieces} ခု`}
                      {!i.active && " · ဖျောက်ထားတယ်"}
                    </span>
                  </span>
                  <span className="num text-[15px] text-mut">{kyat(i.price)}</span>
                </button>
              );
            })}
            {list.length === 0 && <p className="py-6 text-center text-mut">မတွေ့ဘူး</p>}
          </div>
        </div>

        <div className="space-y-4">
          <p className="text-mut">ပြောင်းချင်တာပဲ ရွေးပါ။ မရွေးတာတွေ အရင်အတိုင်း ကျန်မယ်</p>
          <div>
            <p className={label}>ဘယ်ကို ပို့မလဲ</p>
            <div className={row}>
              {(["food", "drink", "self"] as const).map((s) => (
                <button key={s} onClick={() => choose("station", s)} className={`${btn} ${pick(set.station === s)}`}>
                  {stationName[s]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className={label}>သုံးသလောက် ရှင်း</p>
            <div className={row}>
              <button onClick={() => choose("pieces", onCount ? set.pieces : 4)} className={`${btn} ${pick(onCount)}`}>
                ဖွင့်မယ်
              </button>
              <button onClick={() => choose("pieces", 0)} className={`${btn} ${pick(set.pieces === 0)}`}>
                ပိတ်မယ်
              </button>
              {onCount && (
                <label className="flex items-center gap-2">
                  <span className="text-[14px] text-mut">1 ပွဲမှာ ဘယ်နှစ်ခု ပါလဲ</span>
                  <input value={pieces} inputMode="numeric" onFocus={(e) => e.target.select()} onChange={(e) => setPieces(digits(e.target.value, 2))} className={`${box} num w-20`} />
                </label>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-5">
            <div>
              <p className={label}>ဈေး တိုး / လျှော့</p>
              <AddonPrice
                price={set.priceBy ?? 0}
                bad={false}
                onChange={(n) => put("priceBy", n || undefined)}
                onEnterKey={(el) => el.blur()}
              />
            </div>
            <label>
              <span className={`${label} block`}>ပါဆယ်ခ (ကျပ်)</span>
              <input
                value={set.parcelExtra ?? ""}
                inputMode="numeric"
                placeholder="အရင်အတိုင်း"
                onChange={(e) => {
                  const s = digits(e.target.value);
                  put("parcelExtra", s ? Number(s) : undefined);
                }}
                className={`${box} num w-36`}
              />
            </label>
          </div>
          <div>
            <p className={label}>အမျိုးအစား ရွှေ့မယ်</p>
            <select
              value={set.categoryId ?? ""}
              onChange={(e) => put("categoryId", Number(e.target.value) || undefined)}
              className={field}
              aria-label="အမျိုးအစား ရွှေ့မယ်"
            >
              <option value="">အရင်အတိုင်း</option>
              {data.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <p className={label}>လူကြိုက်များထဲ</p>
            <div className={row}>
              <button onClick={() => choose("popular", true)} className={`${btn} ${pick(set.popular === true)}`}>
                <Icon name="star" size={16} />
                ထည့်မယ်
              </button>
              <button onClick={() => choose("popular", false)} className={`${btn} ${pick(set.popular === false)}`}>
                ဖယ်မယ်
              </button>
            </div>
          </div>
          <div>
            <p className={label}>မီနူးမှာ</p>
            <div className={row}>
              <button onClick={() => choose("active", true)} className={`${btn} ${pick(set.active === true)}`}>
                ပြမယ်
              </button>
              <button onClick={() => choose("active", false)} className={`${btn} ${pick(set.active === false)}`}>
                <Icon name="eyeOff" size={16} />
                ဖျောက်ထားမယ်
              </button>
            </div>
          </div>
        </div>
      </div>
    </Sheet>
  );
}
