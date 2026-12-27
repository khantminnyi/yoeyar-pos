"use client";

import { useState } from "react";

const ranges = [
  ["today", "ဒီနေ့"],
  ["yesterday", "မနေ့က"],
  ["week", "ဒီအပတ်"],
  ["lastweek", "ပြီးခဲ့တဲ့အပတ်"],
  ["month", "ဒီလ"],
];

export function RangePick({ value, onChange }: { value: string; onChange: (key: string) => void }) {
  const [picked, setPicked] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-2">
      {ranges.map(([k, label]) => (
        <button
          key={k}
          onClick={() => onChange(k)}
          className={`min-h-12 rounded border px-4 font-semibold whitespace-nowrap ${value === k ? "border-ink bg-ink text-white" : "border-line2 bg-white"}`}
        >
          {label}
        </button>
      ))}
      <label className={`flex min-h-12 items-center gap-2 rounded border px-3 font-semibold ${value === picked && picked ? "border-ink bg-ink text-white" : "border-line2 bg-white"}`}>
        <span className="whitespace-nowrap">လရွေး</span>
        <input
          type="month"
          value={picked}
          onChange={(e) => {
            setPicked(e.target.value);
            // typing a year by hand goes through 0002 and 0020 first
            if (e.target.value >= "2000") onChange(e.target.value);
          }}
          className="num min-h-10 rounded bg-white px-2 text-ink"
        />
      </label>
    </div>
  );
}
