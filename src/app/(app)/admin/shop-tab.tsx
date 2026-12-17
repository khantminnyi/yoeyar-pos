"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { useFeedback } from "@/components/toast";
import { act, ActError, useLive } from "@/lib/live";
import { textLimits, type Settings } from "@/lib/settings-shape";
import { useGuard } from "./guard";
import { field, onEnter } from "./shared";

const errors: Record<string, string> = {
  no_name: "ဆိုင်နာမည် ထည့်ပါ",
  too_long: "စာ ရှည်လွန်းတယ်",
  bad_paper: "စက္ကူအကျယ် မှားနေတယ်",
};

export function ShopTab() {
  const { data, online } = useLive<{ settings: Settings }>("/api/settings");
  const { toast } = useFeedback();
  const guard = useGuard();
  const [draft, setDraft] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const form = draft ?? data?.settings ?? null;

  if (!form) return <p className="p-8 text-center text-mut">{online ? "ခဏစောင့်ပါ..." : "လိုင်းပြတ်နေတယ်"}</p>;

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    guard.set(true);
    setDraft({ ...form, [k]: v });
  };

  async function save() {
    if (busy || !form) return;
    setBusy(true);
    try {
      const res = await act<{ settings: Settings }>({ settings: form }, "/api/settings");
      setDraft((cur) => (cur && cur !== form ? cur : res.settings));
      guard.set(false);
      toast("သိမ်းပြီးပြီ");
    } catch (e) {
      toast((e instanceof ActError && errors[e.code]) || "မသိမ်းရသေးဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
    } finally {
      setBusy(false);
    }
  }

  const text = (k: keyof typeof textLimits, label: string, hint?: string) => (
    <label className="block">
      <span className="mb-1 block font-semibold text-mut">{label}</span>
      <input value={form[k]} maxLength={textLimits[k]} onChange={(e) => set(k, e.target.value)} onKeyDown={(e) => onEnter(e, save)} className={field} />
      {hint && <span className="mt-1 block text-[14px] leading-[1.8] text-mut">{hint}</span>}
    </label>
  );

  return (
    <div className="space-y-4">
      {text("shopName", "ဆိုင်နာမည်")}
      {text("address", "လိပ်စာ")}
      {text("phone", "ဖုန်းနံပါတ်")}
      {text("thanks", "ဘီလ်အောက်ဆုံးက စာ", "ဥပမာ - ကျေးဇူးတင်ပါတယ်")}
      {text("payNote", "ငွေလွှဲရမယ့် နံပါတ်", "မရှင်းရသေးတဲ့ ဘီလ်မှာ ပေါ်မယ်။ ဥပမာ - KBZPay 09 123 456 789")}

      <div>
        <p className="mb-1 font-semibold text-mut">ဘီလ်စက္ကူ အကျယ်</p>
        <div className="flex flex-wrap gap-2">
          {([58, 80] as const).map((mm) => (
            <button
              key={mm}
              onClick={() => set("paperMm", mm)}
              aria-pressed={form.paperMm === mm}
              className={`num min-h-12 rounded border-2 px-6 text-lg font-bold whitespace-nowrap transition-transform active:scale-[0.98] ${
                form.paperMm === mm ? "border-ink bg-ink text-white" : "border-line2 bg-white"
              }`}
            >
              {mm} mm
            </button>
          ))}
        </div>
      </div>

      <button
        onClick={save}
        disabled={busy || !form.shopName.trim()}
        className="flex min-h-14 w-full items-center justify-center gap-2.5 rounded bg-brand px-5 text-lg font-bold whitespace-nowrap text-white transition-transform active:scale-[0.98] disabled:opacity-50"
      >
        <Icon name={busy ? "hourglass" : "checkCircle"} size={22} />
        {busy ? "သိမ်းနေတယ်..." : "သိမ်းမယ်"}
      </button>
    </div>
  );
}
