"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { useFeedback } from "@/components/toast";
import { act, useLive, useNow } from "@/lib/live";

type View = {
  files: { name: string; size: number; at: number }[];
  problems: { local: string | null; extra: string | null };
  hasExtra: boolean;
};

const DAY = 86400_000;

function ago(since: number, now: number) {
  const m = Math.max(0, Math.floor((now - since) / 60000));
  if (m < 1) return "ခုနကပဲ";
  if (m < 60) return `${m} မိနစ်က`;
  if (m < 1440) return `${Math.floor(m / 60)} နာရီက`;
  return `${Math.floor(m / 1440)} ရက်က`;
}

const btn =
  "flex min-h-12 items-center justify-center gap-1.5 whitespace-nowrap rounded border border-line2 bg-white px-4 py-1.5 font-semibold transition-transform active:scale-[0.98] disabled:opacity-50";
const warn = "mt-2 flex items-start gap-2 rounded bg-alert p-3 text-white";

export function BackupCard() {
  const { data } = useLive<View>("/api/backup");
  const now = useNow(30_000);
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);

  const newest = data?.files[0];
  const stale = !!data && (!newest || now - newest.at > DAY);

  const backUp = async () => {
    setBusy(true);
    try {
      await act({}, "/api/backup");
      toast("သိမ်းပြီးပြီ");
    } catch {
      toast("မသိမ်းရသေးဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded border border-line bg-white p-4">
      <h2 className="font-bold">အရန်ဖိုင်</h2>
      <p className="text-mut">ဆိုင်က ကွန်ပျူတာ ပျက်သွားရင်တောင် မီနူးနဲ့ ရောင်းရငွေ စာရင်းတွေ ပြန်ရအောင် အလိုလို သိမ်းထားပေးတယ်။</p>
      {data && (
        <p className="mt-2">
          {newest ? `နောက်ဆုံး သိမ်းတာ ${ago(newest.at, now)}` : "ဘာမှ မသိမ်းထားသေးဘူး"}
        </p>
      )}
      {data && (stale || data.problems.local) && (
        <p className={warn}>
          <Icon name="alert" className="mt-2 shrink-0" />
          <span>{data.problems.local ? "သိမ်းလို့ မရဘူး။ ကွန်ပျူတာ ကြည့်ပေးတဲ့သူကို ပြောပါ" : "တစ်ရက်ကျော်ပြီ မသိမ်းရသေးဘူး"}</span>
        </p>
      )}
      {data?.hasExtra && data.problems.extra && (
        <p className={warn}>
          <Icon name="alert" className="mt-2 shrink-0" />
          <span>USB ထဲ မသိမ်းရသေးဘူး။ USB ထိုးထားလား၊ ပြည့်နေလား ကြည့်ပါ</span>
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={btn} disabled={busy} onClick={backUp}>
          အခု သိမ်းမယ်
        </button>
        {newest && (
          <a className={btn} href={`/api/backup?file=${newest.name}`} download={newest.name}>
            ဒီစက်ထဲ ဒေါင်းမယ်
          </a>
        )}
      </div>
    </section>
  );
}
