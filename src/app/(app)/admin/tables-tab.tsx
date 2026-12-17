"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { useFeedback } from "@/components/toast";
import type { AdminView } from "@/lib/admin";
import { box, btn, digits, errorText, FieldError, onEnter, primary, send } from "./shared";

export function TablesTab({ data }: { data: AdminView }) {
  const { toast, confirm } = useFeedback();
  const count = data.tables.length;
  // null means the box follows the real count, so a live refresh can't eat what's being typed
  const [draft, setDraft] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const shown = draft ?? String(count);
  const want = Number(shown);
  const valid = /^\d+$/.test(shown) && want >= 1;

  async function setTo(n: number) {
    setBusy(true);
    try {
      await send({ type: "setTables", count: n });
      setDraft(null);
      input.current?.blur();
      setErr(null);
      toast(`စားပွဲ ${n} လုံး ဖြစ်ပြီ`);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (want === count) return input.current?.blur();
    if (want < count - 1) {
      const ok = await confirm({ title: `စားပွဲ ${count - want} လုံး ဖြုတ်မလား`, body: `နောက်ဆုံးက ${count - want} လုံး ပျောက်သွားမယ်`, ok: "ဖြုတ်မယ်", danger: true, icon: "trash" });
      if (!ok) return;
    }
    await setTo(want);
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-md space-y-4 rounded border border-line bg-white p-5">
        <p className="text-xl leading-[1.8] font-bold">
          စားပွဲ <span className="num">{count}</span> လုံး
        </p>
        <p className="text-[14px] leading-[1.8] text-mut">နံပါတ် 1 ကနေ အစဉ်လိုက်ပဲ။ ဖြုတ်ရင် နောက်ဆုံးကနေ ဖြုတ်မယ်၊ အော်ဒါမရှိမှ ဖြုတ်လို့ရမယ်။</p>
        <div>
          <span className="mb-1 block text-[14px] text-mut">စုစုပေါင်း စားပွဲ</span>
          <div className="flex flex-wrap gap-2">
            <input
              ref={input}
              value={shown}
              inputMode="numeric"
              onFocus={(e) => e.target.select()}
              onChange={(e) => setDraft(digits(e.target.value, 3))}
              onKeyDown={(e) => onEnter(e, () => valid && !busy && apply())}
              className={`${box} num w-28`}
              aria-label="စားပွဲ အရေအတွက်"
            />
            <button disabled={busy || !valid || want === count} onClick={apply} className={primary}>
              <Icon name="check" size={18} />
              ထားမယ်
            </button>
          </div>
          <FieldError text={err} />
        </div>
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <button disabled={busy || count <= 1} onClick={() => setTo(count - 1)} className={btn}>
            <Icon name="minus" size={16} />
            တစ်လုံး ဖြုတ်မယ်
          </button>
          <button disabled={busy} onClick={() => setTo(count + 1)} className={btn}>
            <Icon name="plus" size={16} />
            တစ်လုံး ထည့်မယ်
          </button>
        </div>
      </div>
    </div>
  );
}
