"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { useMe } from "@/components/me";
import { Log } from "./log";
import { Shelf } from "./shelf";

export default function StockPage() {
  const me = useMe();
  const [view, setView] = useState<"shelf" | "log">("shelf");

  if (me.role !== "owner") {
    return (
      <main className="flex h-full flex-col items-center justify-center gap-4 p-6">
        <p className="text-lg leading-[1.8] font-semibold">ဒါ ဆိုင်ရှင်အတွက်ပဲ</p>
        <Link href="/tables" className="flex min-h-12 items-center rounded bg-brand px-5 font-bold text-white">
          စားပွဲတွေ
        </Link>
      </main>
    );
  }

  return (
    <main className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-white px-4 py-2">
        <Link href="/tables" className="flex min-h-12 items-center gap-1.5 rounded border border-line2 px-3.5 font-semibold">
          <Icon name="back" size={20} />
          ပြန်
        </Link>
        <h1 className="text-2xl leading-[1.8] font-bold">ပစ္စည်းစာရင်း</h1>
        <div className="flex gap-2">
          {([["shelf", "လက်ကျန်"], ["log", "အဝယ်၊ အသုံး"]] as const).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setView(k)}
              className={`min-h-12 rounded border px-4 font-semibold whitespace-nowrap ${view === k ? "border-ink bg-ink text-white" : "border-line2"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>
      {view === "shelf" ? <Shelf /> : <Log />}
    </main>
  );
}
