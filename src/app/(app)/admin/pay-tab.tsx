"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { useFeedback } from "@/components/toast";
import type { AdminView } from "@/lib/admin";
import { act, useLive } from "@/lib/live";
import type { Settings } from "@/lib/settings-shape";
import { box, btn, errorText, field, FieldError, onEnter, pick, primary, send } from "./shared";

export function PayTab({ data }: { data: AdminView }) {
  const { toast } = useFeedback();
  const [err, setErr] = useState<{ id: number | null; text: string } | null>(null);
  const [adding, setAdding] = useState("");
  const [cash, setCash] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data: shop } = useLive<{ settings: Settings }>("/api/settings");
  const [notesBusy, setNotesBusy] = useState(false);

  async function setNotes(on: boolean) {
    if (notesBusy) return;
    setNotesBusy(true);
    try {
      await act({ settings: { cashNotes: on } }, "/api/settings");
      toast(on ? "ငွေစက္ကူ ခလုတ်တွေ ပြမယ်" : "ငွေစက္ကူ ခလုတ်တွေ မပြတော့ဘူး");
    } catch {
      toast("မသိမ်းရသေးဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
    } finally {
      setNotesBusy(false);
    }
  }

  async function save(body: Record<string, unknown>, id: number | null, ok?: string) {
    try {
      await send({ type: "payMethod", ...body });
      setErr(null);
      if (ok) toast(ok);
      return true;
    } catch (e) {
      setErr({ id, text: errorText(e) });
      return false;
    }
  }

  const move = (id: number, dir: -1 | 1) => send({ type: "movePayMethod", id, dir }).catch((e) => setErr({ id, text: errorText(e) }));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-xl space-y-3 rounded border border-line bg-white p-4 sm:p-5">
        <p className="text-[14px] leading-[1.8] text-mut">ငွေရှင်းတဲ့အခါ ဒီခလုတ်တွေ ဒီအစဉ်အတိုင်း ပေါ်မယ်။ မသုံးတော့တာ ဖျောက်ထားလို့ရတယ်။</p>
        {data.methods.map((m, i) => (
          <div key={m.id}>
            <div className="flex flex-wrap items-center gap-2">
              <Icon name={m.cash ? "cash" : "phone"} size={20} className={m.active ? "" : "text-faint"} />
              <input
                key={m.name}
                defaultValue={m.name}
                onBlur={(e) => e.target.value.trim() !== m.name && save({ id: m.id, name: e.target.value }, m.id, "နာမည် ပြောင်းပြီးပြီ")}
                onKeyDown={(e) => onEnter(e, () => e.currentTarget.blur())}
                className={`${box} min-w-0 flex-1 basis-40 ${m.active ? "" : "text-faint line-through"}`}
              />
              <button disabled={i === 0} onClick={() => move(m.id, -1)} className={`${btn} w-12 px-0`} aria-label="အပေါ်ရွှေ့">
                <Icon name="up" size={16} />
              </button>
              <button disabled={i === data.methods.length - 1} onClick={() => move(m.id, 1)} className={`${btn} w-12 px-0`} aria-label="အောက်ရွှေ့">
                <Icon name="down" size={16} />
              </button>
              <button onClick={() => save({ id: m.id, active: !m.active }, m.id)} className={btn}>
                <Icon name={m.active ? "eyeOff" : "plus"} size={16} />
                {m.active ? "ဖျောက်ထားမယ်" : "ပြန်ပြမယ်"}
              </button>
            </div>
            {err?.id === m.id && <FieldError text={err.text} />}
          </div>
        ))}
        <form
          className="space-y-2 border-t border-line pt-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!adding.trim() || busy) return;
            setBusy(true);
            if (await save({ name: adding, cash }, null, "ထည့်ပြီးပြီ")) setAdding("");
            setBusy(false);
          }}
        >
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setCash(false)} className={`${btn} ${pick(!cash)}`}>
              <Icon name="phone" size={16} />
              အက်ပ်နဲ့ ပေးတာ
            </button>
            <button type="button" onClick={() => setCash(true)} className={`${btn} ${pick(cash)}`}>
              <Icon name="cash" size={16} />
              ငွေသား
            </button>
          </div>
          <div className="flex gap-2">
            <input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="ဥပမာ UAB Pay" className={field} />
            <button disabled={busy} className={`${primary} shrink-0`}>
              <Icon name="plus" size={16} />
              ထည့်မယ်
            </button>
          </div>
          {err?.id === null && <FieldError text={err.text} />}
          <p className="text-[14px] leading-[1.8] text-mut">ငွေသားကိုပဲ အမ်းငွေ တွက်ပေးမယ်</p>
        </form>
      </div>
      {shop && (
        <div className="mt-4 max-w-xl space-y-2 rounded border border-line bg-white p-4 sm:p-5">
          <p className="font-semibold">ငွေသား ရှင်းရင်</p>
          <div className="flex flex-wrap gap-2">
            <button disabled={notesBusy} onClick={() => !shop.settings.cashNotes && setNotes(true)} className={`${btn} ${pick(shop.settings.cashNotes)}`}>
              <Icon name="cash" size={16} />
              တစ်ရွက်ချင်း နှိပ်မယ်
            </button>
            <button disabled={notesBusy} onClick={() => shop.settings.cashNotes && setNotes(false)} className={`${btn} ${pick(!shop.settings.cashNotes)}`}>
              တစ်ခါတည်း ရွေးမယ်
            </button>
          </div>
          <p className="text-[14px] leading-[1.8] text-mut">
            တစ်ရွက်ချင်းဆိုရင် 1,000 ကို နှစ်ခါ နှိပ်တာက 2,000 ပေးတာ။ နှစ်မျိုးလုံး ပြန်အမ်းရမယ့်ငွေ တွက်ပေးမယ်။
          </p>
        </div>
      )}
    </div>
  );
}
