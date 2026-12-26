"use client";

import { useState } from "react";
import { BillLines } from "@/components/bill";
import { Icon } from "@/components/icons";
import { Offline } from "@/components/offline";
import { Sheet } from "@/components/sheet";
import type { dayDetail, LogEntry, range } from "@/lib/days";
import { useLive } from "@/lib/live";
import type { Line } from "@/lib/views";
import { kyat, tableName } from "@/lib/my";
import { ReopenButton } from "./drawer";
import { dateOf, overShort, timeOf } from "./fmt";

type Range = ReturnType<typeof range>;
type Detail = ReturnType<typeof dayDetail>;

const ranges = [
  ["today", "ဒီနေ့"],
  ["yesterday", "မနေ့က"],
  ["week", "ဒီအပတ်"],
  ["month", "ဒီလ"],
];

function logWords(e: LogEntry) {
  const d = e.detail ?? "";
  if (e.what === "off") return `ဘီလ်ကနေ ဖယ်တယ် · ${d}`;
  if (e.what === "off_undone") return `ဖယ်တာ ပြန်ထည့်တယ် · ${d}`;
  if (e.what === "counted") return `သုံးတာ ရေတယ် · ${d}`;
  if (e.what === "reopen") return `ရှင်းပြီးသား ပြန်ဖွင့်တယ်${d ? ` · ${d}` : ""}`;
  if (e.what === "cancelled") return `ဖျက်ဖို့ ပြောတာ ကိုယ်တိုင် ဖျက်တယ် · ${d}`;
  if (e.what === "changed") return `ပြောင်းဖို့ ပြောတာ ကိုယ်တိုင် ပြောင်းတယ် · ${d}`;
  if (e.what === "empty") return "အော်ဒါရှိတဲ့ စားပွဲကို 0 ကျပ်နဲ့ ပိတ်တယ်";
  if (e.what === "float") return `စဖွင့်တဲ့ ငွေ · ${d}`;
  return `ငွေပေးနည်း ပြင်တယ် · ${d}`;
}

const offText = (n: number) => (n === 0 ? overShort(0) : `${kyat(Math.abs(n))} ${overShort(n)}`);

export function History({ jump }: { jump: number | null }) {
  const [key, setKey] = useState("today");
  const [picked, setPicked] = useState("");
  const [open, setOpen] = useState<number | null>(jump);
  const { data, online } = useLive<Range>(`/api/days?v=range&r=${key}`);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <Offline online={online} />
      <div className="mx-auto max-w-3xl space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {ranges.map(([k, label]) => (
            <button
              key={k}
              onClick={() => setKey(k)}
              className={`min-h-12 rounded border px-4 font-semibold whitespace-nowrap ${key === k ? "border-ink bg-ink text-white" : "border-line2 bg-white"}`}
            >
              {label}
            </button>
          ))}
          <label className={`flex min-h-12 items-center gap-2 rounded border px-3 font-semibold ${key === picked && picked ? "border-ink bg-ink text-white" : "border-line2 bg-white"}`}>
            <span className="whitespace-nowrap">လရွေး</span>
            <input
              type="month"
              value={picked}
              onChange={(e) => {
                setPicked(e.target.value);
                // typing a year by hand goes through 0002 and 0020 first
                if (e.target.value >= "2000") setKey(e.target.value);
              }}
              className="num min-h-10 rounded bg-white px-2 text-ink"
            />
          </label>
        </div>

        {data && (
          <>
            <section className="rounded bg-white p-4 shadow-[var(--shadow-card)]">
              <p className="num text-3xl font-bold">
                {kyat(data.total)} <span className="text-lg">ကျပ်</span>
              </p>
              <p className="mt-1 text-mut">
                ဘီလ် <b className="num text-ink">{data.n}</b> ခု · ရောင်းတဲ့ရက် တစ်ရက်ကို ပျမ်းမျှ <b className="num text-ink">{kyat(data.average)}</b> ကျပ် <span className="whitespace-nowrap">({data.dayCount} ရက်)</span>
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {data.methods.map((m) => (
                  <div key={m.name} className="rounded border border-line px-3 py-1.5">
                    <p className="text-[14px] text-mut">
                      {m.name || "မမှတ်ထားဘူး"} · <span className="num">{m.n}</span> ခု
                    </p>
                    <p className="num text-lg font-bold">{kyat(m.sum)}</p>
                  </div>
                ))}
              </div>
              {data.n > 0 && (
                <a
                  href={`/api/days?v=csv&r=${key}`}
                  download
                  className="mt-3 inline-flex min-h-12 items-center gap-2 rounded border border-line2 px-4 font-semibold whitespace-nowrap"
                >
                  <Icon name="receipt" size={20} />
                  Excel ဖိုင် ယူမယ်
                </a>
              )}
            </section>

            <Items title="ရောင်းအကောင်းဆုံး" items={data.items} />

            <section className="rounded bg-white p-2 shadow-[var(--shadow-card)]">
              {data.days.length === 0 && <p className="p-4 text-center text-mut">ဘာမှ မရှိဘူး</p>}
              <ul className="divide-y divide-line">
                {data.days.map((day) => (
                  <li key={day.start}>
                    <button onClick={() => setOpen(day.start)} className="flex min-h-14 w-full items-center gap-3 px-2 py-1 text-left">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{dateOf(day.start)}</p>
                        <p className="text-[14px] text-mut">
                          ဘီလ် <span className="num">{day.n}</span> ခု · {day.methods.map((m) => `${m.name || "-"} ${kyat(m.sum)}`).join(" · ")}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="num text-lg font-bold">{kyat(day.total)}</p>
                        <p className={`text-[14px] ${(day.overShort ?? 0) < 0 || day.missed ? "text-alert" : "text-mut"} ${day.missed ? "font-semibold" : ""}`}>
                          {day.closed ? offText(day.overShort ?? 0) : day.missed ? "မပိတ်ခဲ့ဘူး" : "မပိတ်ရသေးဘူး"}
                        </p>
                      </div>
                      <Icon name="up" size={18} className="rotate-90 text-faint" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>

      {open !== null && <DaySheet start={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Items({ title, items, plain }: { title: string; plain?: boolean; items: { name: string; qty: number; money: number }[] }) {
  if (items.length === 0) return null;
  return (
    <section className={plain ? "" : "rounded bg-white p-4 shadow-[var(--shadow-card)]"}>
      <h2 className="mb-1 text-lg font-bold">{title}</h2>
      <ul className="divide-y divide-line">
        {items.map((it) => (
          <li key={it.name} className="flex items-baseline gap-3 py-1">
            <span className="min-w-0 flex-1 font-semibold break-words">{it.name}</span>
            <span className="num w-12 text-right font-bold">{it.qty}</span>
            <span className="num w-24 text-right text-mut">{kyat(it.money)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DaySheet({ start, onClose }: { start: number; onClose: () => void }) {
  const { data } = useLive<Detail>(`/api/days?v=day&start=${start}`);
  const peak = Math.max(1, ...(data?.hours.map((h) => h.n) ?? []));
  const closed = data?.day?.closedAt != null;
  const [bill, setBill] = useState<number | null>(null);

  return (
    <Sheet title={dateOf(start)} onClose={onClose} width={680}>
      {data && (
        <div className="space-y-5">
          <div>
            <p className="num text-3xl font-bold">
              {kyat(data.total)} <span className="text-lg">ကျပ်</span> <span className="text-base font-semibold text-mut">· ဘီလ် {data.bills.length} ခု</span>
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {data.methods.map((m) => (
                <span key={m.name} className="num rounded bg-canvas px-3 py-1 font-semibold">
                  {m.name || "-"} {kyat(m.sum)}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded bg-canvas p-3">
            {data.day?.openingCash != null && (
              <p>
                စဖွင့်တဲ့ ငွေ <b className="num">{kyat(data.day.openingCash)}</b>
                {data.day.openingBy && <span className="text-mut"> · {data.day.openingBy}</span>}
              </p>
            )}
            <p>
              ရှိသင့်တဲ့ ငွေသား <b className="num">{kyat(data.expected)}</b>
            </p>
            {closed ? (
              <>
                <p>
                  ရေတွက်တာ <b className="num">{kyat(data.day?.countedCash ?? 0)}</b> · {data.day?.closedBy} · <span className="num">{timeOf(data.day?.closedAt ?? 0)}</span>
                </p>
                <p className={`font-bold ${(data.overShort ?? 0) < 0 ? "text-alert" : ""}`}>{offText(data.overShort ?? 0)}</p>
                {data.changedSince !== 0 && (
                  <p className="font-semibold text-alert">
                    ရေတွက်ပြီးမှ ငွေသား {kyat(Math.abs(data.changedSince))} ကျပ် {data.changedSince > 0 ? "ထပ်ဝင်လာတယ်" : "ထွက်သွားတယ်"}
                  </p>
                )}
                {data.day?.note && <p className="text-mut">{data.day.note}</p>}
                {data.canReopen && <ReopenButton start={start} after={onClose} />}
              </>
            ) : (
              <p className={data.past ? "font-semibold text-alert" : "text-mut"}>{data.past ? "မပိတ်ခဲ့ဘူး၊ ဘယ်သူမှ မရေခဲ့ဘူး" : "မပိတ်ရသေးဘူး"}</p>
            )}
          </div>

          {data.log.length > 0 && (
            <div>
              <h3 className="mb-1 text-lg font-bold">ပြင်ထားတာတွေ</h3>
              {data.logTotals.offN > 0 && (
                <p className="mb-1 text-mut">
                  ဘီလ်ကနေ ဖယ်တာ <b className="num text-ink">{data.logTotals.offN}</b> ခု · <b className="num text-ink">{kyat(data.logTotals.offSum)}</b> ကျပ်
                </p>
              )}
              <ul className="divide-y divide-line">
                {data.log.map((e) => (
                  <li key={e.id} className="flex items-baseline gap-x-3 py-1.5">
                    <span className="num w-12 shrink-0 text-mut">{timeOf(e.at)}</span>
                    <div className="min-w-0 flex-1">
                      <p>
                        <b>{e.label && e.kind ? tableName(e.label, e.kind) : "အံဆွဲ"}</b> <span className="text-[14px] text-mut">· {e.by ?? "-"}</span>
                      </p>
                      <p className="break-words">{logWords(e)}</p>
                    </div>
                    <b className="num shrink-0 text-right">{kyat(e.amount)}</b>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.moves.length > 0 && (
            <div>
              <h3 className="mb-1 text-lg font-bold">အံဆွဲထဲ ထည့် / ထုတ်</h3>
              <ul className="divide-y divide-line">
                {data.moves.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-baseline gap-x-3 py-1.5">
                    <span className="num w-12 text-mut">{timeOf(m.at)}</span>
                    <span className="min-w-0 flex-1 break-words">
                      <span className={m.removedAt ? "text-faint line-through" : ""}>{m.note}</span>
                      <span className="text-[14px] text-mut">
                        {m.by && ` · ${m.by}`}
                        {m.removedAt && ` · ဖယ်ပြီး${m.removedBy ? ` (${m.removedBy})` : ""}`}
                      </span>
                    </span>
                    <b className={`num ${m.removedAt ? "text-faint line-through" : ""}`}>
                      {m.out ? "ထုတ်" : "ထည့်"} {kyat(m.amount)}
                    </b>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <Items plain title="ရောင်းအကောင်းဆုံး" items={data.items} />

          <div>
            <h3 className="mb-1 text-lg font-bold">စားပွဲထိုးအလိုက်</h3>
            <ul className="divide-y divide-line">
              {data.waiters.map((w) => (
                <li key={w.name ?? ""} className="flex items-baseline gap-3 py-1.5">
                  <span className="min-w-0 flex-1 font-semibold">{w.name ?? "-"}</span>
                  <span className="num text-mut">ဘီလ် {w.n} ခု</span>
                  <b className="num w-24 text-right">{kyat(w.sum)}</b>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-1 text-lg font-bold">လူအများဆုံး အချိန်</h3>
            <ul className="space-y-1">
              {data.hours.map((h) => (
                <li key={h.hour} className="flex items-center gap-2">
                  <span className="num w-12 text-right text-[14px] text-mut">{String(h.hour).padStart(2, "0")}:00</span>
                  <div className="h-4 flex-1 rounded-sm bg-canvas">
                    <div className="h-4 rounded-sm bg-ink" style={{ width: `${(h.n / peak) * 100}%` }} />
                  </div>
                  <span className="num w-8 text-[14px] font-semibold">{h.n}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* a busy day has a hundred of these, so they go last */}
          <div>
            <h3 className="mb-1 text-lg font-bold">ဘီလ်တွေ</h3>
            <ul className="divide-y divide-line">
              {data.bills.map((b) => (
                <li key={b.id}>
                  <button
                    onClick={() => setBill(bill === b.id ? null : b.id)}
                    aria-expanded={bill === b.id}
                    className="flex min-h-12 w-full items-center gap-x-3 py-1.5 text-left"
                  >
                    <span className="num w-12 shrink-0 text-mut">{timeOf(b.at)}</span>
                    <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
                      <span className="font-semibold whitespace-nowrap">{tableName(b.label, b.kind)}</span>
                      <span className="text-[14px] text-mut">
                        {b.method || "-"}
                        {b.closer && ` · ${b.closer}`}
                      </span>
                    </span>
                    <b className="num w-20 shrink-0 text-right">{kyat(b.total)}</b>
                    <Icon name={bill === b.id ? "up" : "down"} size={18} className="shrink-0 text-faint" />
                  </button>
                  {bill === b.id && <BillBody id={b.id} />}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function BillBody({ id }: { id: number }) {
  const { data } = useLive<{ lines: Line[] }>(`/api/days?v=bill&id=${id}`);
  if (!data) return <p className="pb-2 text-mut">...</p>;
  return (
    <div className="mb-2 rounded bg-canvas px-3">
      <BillLines lines={data.lines} />
    </div>
  );
}
