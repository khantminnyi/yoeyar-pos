"use client";

import { useState } from "react";
import { useFeedback } from "@/components/toast";
import { act, ActError } from "@/lib/live";
import { dayStart } from "@/lib/my";

export const card = "rounded bg-white p-4 shadow-[var(--shadow-card)]";
export const box = "min-h-12 w-full rounded border border-line2 bg-white px-3 text-lg leading-[1.8]";
export const save = "min-h-14 w-full rounded bg-brand px-4 text-lg leading-[1.8] font-bold text-white disabled:opacity-40";

export const amt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

export const today = () => new Date(dayStart() + 6.5 * 3600_000).toISOString().slice(0, 10);

// a tablet with a wrong clock shouldn't decide the day, only someone who picked another one
export const sent = (day: string) => (day === today() ? undefined : day);

function problem(e: unknown) {
  const code = e instanceof ActError ? e.code : "";
  if (code === "same_name") return "ဒီနာမည်နဲ့ ရှိပြီးသား";
  if (code === "bad_qty" || code === "bad_amount") return "ဂဏန်း မှားနေတယ်";
  if (code === "unit_used") return "မှတ်ထားတာ ရှိနေပြီ။ ဘာနဲ့ ရေတွက်လဲ ဆိုတာ ပြောင်းလို့ မရတော့ဘူး";
  if (code === "bad_day") return "ရက်စွဲ မှားနေတယ်";
  if (code === "no_item" || code === "no_move") return "ဒါ မရှိတော့ဘူး";
  return "မသွားဘူး။ ပြန်နှိပ်ပါ";
}

const said: Record<string, string> = { removeStock: "ဖျက်ပြီးပြီ", removeCost: "ဖျက်ပြီးပြီ", hideItem: "ဖြုတ်ပြီးပြီ" };

export function useSend() {
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  async function send(body: Record<string, unknown>, done?: () => void) {
    if (busy) return;
    setBusy(true);
    try {
      await act(body, "/api/stock");
      toast(said[String(body.type)] ?? "မှတ်ပြီးပြီ");
      done?.();
    } catch (e) {
      toast(problem(e), { kind: "alert" });
    } finally {
      setBusy(false);
    }
  }
  return { busy, send };
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block leading-[1.8] font-semibold text-mut">{label}</span>
      {children}
    </label>
  );
}

export function Qty({ value, onChange, unit, label, focus }: { value: string; onChange: (v: string) => void; unit: string; label: string; focus?: boolean }) {
  return (
    <Field label={label}>
      <span className="flex items-center gap-2">
        <input
          inputMode="decimal"
          autoFocus={focus}
          value={value}
          onFocus={(e) => e.target.select()}
          // a burmese keyboard types its own digits
          onChange={(e) => {
            const s = e.target.value.replace(/[၀-၉]/g, (c) => String(c.charCodeAt(0) - 0x1040)).replace(",", ".");
            if (/^\d{0,6}(\.\d{0,2})?$/.test(s)) onChange(s);
          }}
          className={`${box} num font-bold`}
        />
        <span className="shrink-0 font-semibold">{unit}</span>
      </span>
    </Field>
  );
}

export function DayBox({ value, onChange, counted }: { value: string; onChange: (v: string) => void; counted?: string | null }) {
  return (
    <Field label="ဘယ်နေ့လဲ">
      <input type="date" value={value} max={today()} onChange={(e) => onChange(e.target.value)} className={`${box} num`} />
      {counted && value && value < counted && <span className="mt-1 block leading-[1.8] text-mut">အဲဒီနောက် ပြန်ရေပြီးသားမို့ လက်ကျန် မပြောင်းဘူး</span>}
    </Field>
  );
}
