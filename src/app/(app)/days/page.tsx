"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { useMe } from "@/components/me";
import { Compare } from "./compare";
import { Drawer } from "./drawer";
import { History } from "./history";
import { Staff } from "./staff";

export default function DaysPage() {
  const me = useMe();
  const [view, setView] = useState<"drawer" | "history" | "compare" | "staff">("drawer");
  const [jump, setJump] = useState<number | null>(null);

  if (me.role !== "owner" && me.role !== "cashier") {
    return (
      <main className="flex h-full flex-col items-center justify-center gap-4 p-6">
        <p className="text-lg font-semibold">ဒါ ငွေကိုင်အတွက်ပဲ</p>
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
        <h1 className="text-2xl leading-[1.8] font-bold">ငွေစာရင်း</h1>
        {me.role === "owner" && (
          <div className="flex flex-wrap gap-2">
            {([["drawer", "ဒီနေ့ အံဆွဲ"], ["history", "မှတ်တမ်း"], ["compare", "အရောင်း၊ အဝယ်"], ["staff", "ဝန်ထမ်း၊ အချိန်"]] as const).map(([k, label]) => (
              <button
                key={k}
                onClick={() => {
                  setJump(null);
                  setView(k);
                }}
                className={`min-h-12 rounded border px-4 font-semibold whitespace-nowrap ${view === k ? "border-ink bg-ink text-white" : "border-line2"}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </header>
      {view === "drawer" ? (
        <Drawer
          onLog={(start) => {
            setJump(start);
            setView("history");
          }}
        />
      ) : view === "compare" ? (
        <Compare />
      ) : view === "staff" ? (
        <Staff />
      ) : (
        <History jump={jump} />
      )}
    </main>
  );
}
