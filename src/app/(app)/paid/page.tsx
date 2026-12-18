"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BillLines, MethodButtons } from "@/components/bill";
import { Icon } from "@/components/icons";
import { useMe } from "@/components/me";
import { Offline } from "@/components/offline";
import { TableBadge } from "@/components/ready-column";
import { Sheet } from "@/components/sheet";
import { useFeedback } from "@/components/toast";
import { act, useLive } from "@/lib/live";
import { yangonTime } from "@/lib/lines";
import { kyat, tableName } from "@/lib/my";
import type { PaidBill, PaidTab, PayMethod } from "@/lib/views";
import { reopenError } from "../tab/[id]/pay";

type Data = { paid: PaidTab[]; methods: PayMethod[]; showTotals: boolean };

export default function PaidPage() {
  const me = useMe();
  const { data, online } = useLive<Data>(me.canClose ? "/api/view?v=paid" : null);
  const [open, setOpen] = useState<number | null>(null);
  const shown = data?.paid.find((p) => p.tabId === open) ?? null;

  if (!me.canClose) {
    return (
      <main className="flex h-full flex-col items-center justify-center gap-4 p-6">
        <p className="text-lg font-semibold">ဒါ ငွေကိုင်အတွက်ပဲ</p>
        <Link href="/tables" className="flex min-h-12 items-center rounded bg-brand px-5 font-bold text-white">
          စားပွဲတွေ
        </Link>
      </main>
    );
  }

  const byMethod = new Map<string, { n: number; sum: number }>();
  for (const p of data?.paid ?? []) {
    const k = p.method || "မမှတ်ထားဘူး";
    const had = byMethod.get(k) ?? { n: 0, sum: 0 };
    byMethod.set(k, { n: had.n + 1, sum: had.sum + p.total });
  }
  const all = (data?.paid ?? []).reduce((s, p) => s + p.total, 0);

  return (
    <main className="flex h-full flex-col">
      <Offline online={online} />
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-white px-4 py-2">
        <Link href="/tables" className="flex min-h-12 items-center gap-1.5 rounded border border-line2 px-3.5 font-semibold">
          <Icon name="back" size={20} />
          ပြန်
        </Link>
        <h1 className="text-2xl leading-[1.8] font-bold">ဒီနေ့ ရှင်းပြီးသား</h1>
        <span className="num rounded bg-canvas px-2.5 py-0.5 font-semibold">{data?.paid.length ?? 0}</span>
      </header>

      {data?.showTotals && data.paid.length > 0 && (
        <div className="flex flex-wrap gap-2 border-b border-line bg-white px-4 py-3">
          {[...byMethod].map(([name, v]) => (
            <div key={name} className="rounded border border-line px-3 py-1.5">
              <p className="text-[14px] leading-[1.8] text-mut">
                {name} · <span className="num">{v.n}</span> ခု
              </p>
              <p className="num text-lg font-bold">{kyat(v.sum)}</p>
            </div>
          ))}
          <div className="rounded bg-ink px-3 py-1.5 text-white">
            <p className="text-[14px] leading-[1.8] opacity-80">စုစုပေါင်း</p>
            <p className="num text-lg font-bold">{kyat(all)}</p>
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {data && data.paid.length === 0 && <p className="p-8 text-center text-lg text-mut">ဒီနေ့ ရှင်းပြီးတာ မရှိသေးဘူး</p>}
        <ul className="mx-auto max-w-3xl space-y-2">
          {data?.paid.map((p) => (
            <li key={p.tabId}>
              <button
                onClick={() => setOpen(p.tabId)}
                className="anim-in flex w-full items-center gap-3 rounded bg-white px-3 py-2 text-left shadow-[var(--shadow-card)] transition-transform active:scale-[0.99]"
              >
                <TableBadge label={p.label} kind={p.kind} />
                <div className="min-w-0 flex-1 leading-[1.8]">
                  <p className="num text-xl font-bold">{kyat(p.total)} ကျပ်</p>
                  <p className="text-[14px] text-mut">
                    <span className="num">{yangonTime(p.closedAt)}</span>
                    {p.closedBy && ` · ${p.closedBy}`}
                  </p>
                </div>
                <span className="flex items-center gap-1.5 rounded bg-canvas px-3 py-1 font-semibold">
                  {p.method && <Icon name={data.methods.find((m) => m.id === p.methodId)?.cash ? "cash" : "phone"} size={18} />}
                  {p.method || "မမှတ်ထားဘူး"}
                </span>
                <Icon name="up" size={18} className="rotate-90 text-faint" />
              </button>
            </li>
          ))}
        </ul>
      </div>

      {shown && data && <PaidSheet p={shown} methods={data.methods} onClose={() => setOpen(null)} />}
    </main>
  );
}

function PaidSheet({ p, methods, onClose }: { p: PaidTab; methods: PayMethod[]; onClose: () => void }) {
  const router = useRouter();
  const { toast, confirm } = useFeedback();
  const [busy, setBusy] = useState(false);
  const name = tableName(p.label, p.kind);
  // the list has no lines, they come when the bill is opened
  const { data } = useLive<{ bill: PaidBill }>(`/api/view?v=paidbill&id=${p.tabId}`);

  async function change(m: PayMethod) {
    if (m.id === p.methodId || busy) return;
    setBusy(true);
    try {
      await act({ type: "changePay", tabId: p.tabId, methodId: m.id });
      toast(`${m.name} လို့ ပြင်ပြီးပြီ`);
    } catch {
      toast("မပြင်ရသေးဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
    } finally {
      setBusy(false);
    }
  }

  async function reopen() {
    if (busy) return;
    const sure = await confirm({
      title: `${name} ပြန်ဖွင့်မလား`,
      body: "မှားပိတ်မိရင်ပဲ ပြန်ဖွင့်ပါ။ ဘီလ်က ဒီစာရင်းထဲက ထွက်သွားမယ်။",
      ok: "ပြန်ဖွင့်မယ်",
      icon: "undo",
    });
    if (!sure) return;
    setBusy(true);
    try {
      await act({ type: "reopen", tabId: p.tabId });
      toast(`${name} ပြန်ဖွင့်ပြီးပြီ`, { kind: "info" });
      router.push(`/tab/${p.tabId}`);
    } catch (e) {
      toast(reopenError(e), { kind: "alert" });
      setBusy(false);
    }
  }

  return (
    <Sheet title={`${name} · ${yangonTime(p.closedAt)}`} onClose={onClose} width={620}>
      {data ? <BillLines lines={data.bill.lines} /> : <p className="py-2 text-mut">...</p>}
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 border-t-2 border-ink pt-3">
        <span className="text-lg font-semibold">စုစုပေါင်း</span>
        <b className="num text-3xl break-all">{kyat(p.total)} ကျပ်</b>
      </div>
      <Link
        href={`/receipt/${p.tabId}`}
        className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded border border-line2 font-semibold whitespace-nowrap"
      >
        <Icon name="receipt" size={20} />
        ဘီလ် ထုတ်မယ်
      </Link>
      <p className="mt-5 mb-2 font-semibold text-mut">ဘာနဲ့ ရှင်းလဲ (မှားရင် ပြင်ပါ)</p>
      <MethodButtons methods={methods} value={p.methodId} onPick={change} />
      <button
        onClick={reopen}
        disabled={busy}
        className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded border border-line2 font-semibold disabled:opacity-50"
      >
        <Icon name="undo" size={20} />
        မှားပိတ်မိလို့ ပြန်ဖွင့်မယ်
      </button>
    </Sheet>
  );
}
