"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useMe } from "@/components/me";
import { BillLines, billOf, MethodButtons } from "@/components/bill";
import { Icon } from "@/components/icons";
import { StatusPill } from "@/components/status";
import { useFeedback } from "@/components/toast";
import { Sheet } from "@/components/sheet";
import { lineKey } from "@/lib/lines";
import { act, ActError } from "@/lib/live";
import { kyat, tableName } from "@/lib/my";
import type { Line, PayMethod, TabView } from "@/lib/views";
import { UsedCount } from "./used";

// closing a bill, from the order screen and from the pay button on the tables screen
export function usePay(onPaid: () => void) {
  const me = useMe();
  const router = useRouter();
  const { toast } = useFeedback();
  const [closing, setClosing] = useState(false);

  async function pay(tab: Pick<TabView, "tabId" | "label" | "kind">, m: PayMethod | null, total: number) {
    if (closing) return;
    const { tabId } = tab;
    const name = tableName(tab.label, tab.kind);
    setClosing(true);
    try {
      await act({ type: "close", tabId, methodId: m?.id ?? null, expect: total });
      toast(m ? `${name} ပိတ်ပြီးပြီ · ${m.name} ${kyat(total)}` : `${name} ပိတ်ပြီးပြီ`, {
        sound: "ok",
        // an empty table let go needs no undo, and only people who close can reopen
        action:
          m && me.canClose
            ? {
                label: "ပြန်ဖွင့်",
                run: () =>
                  act({ type: "reopen", tabId })
                    .then(() => {
                      toast(`${name} ပြန်ဖွင့်ပြီးပြီ`, { kind: "info" });
                      router.push(`/tab/${tabId}`);
                    })
                    .catch((e) => toast(reopenError(e), { kind: "alert" })),
              }
            : undefined,
      });
      onPaid();
    } catch (e) {
      toast(closeError(e), { kind: "alert" });
    } finally {
      setClosing(false);
    }
  }
  return { pay, closing };
}

function closeError(e: unknown) {
  switch (e instanceof ActError ? e.code : null) {
    case "bill_changed":
      return "ဘီလ် ပြောင်းသွားတယ်။ ကြည့်ပြီး ပြန်နှိပ်ပါ";
    case "not_done":
      return "မပေးရသေးတာ ကျန်သေးတယ်";
    case "not_allowed":
      return "စားပွဲ ပိတ်ခွင့် မရှိဘူး";
    case "tab_closed":
      return "ဒီစားပွဲ ပိတ်ပြီးသားပါ";
    case "bad_method":
      return "ဒီနည်းနဲ့ ရှင်းလို့ မရတော့ဘူး။ တခြားနည်း ရွေးပါ";
    default:
      return "မပိတ်ရသေးဘူး။ ပြန်နှိပ်ပါ";
  }
}

// notes people actually hand over, so the cashier doesn't type
function likelyNotes(total: number) {
  const ups = [1000, 5000, 10000, 20000, 50000].map((n) => Math.ceil(total / n) * n);
  return [...new Set(ups)].filter((n) => n > total).slice(0, 3);
}

// the notes in people's wallets. 50 is too rare to be worth a button
const NOTES = [100, 200, 500, 1000, 5000, 10000, 20000];

// on a phone these open below the fold. the scroll margin keeps them clear of the pay button stuck to the bottom
const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

export function PaySheet({
  tab,
  methods,
  cashNotes,
  busy,
  canAnswer,
  onPay,
  onClose,
}: {
  tab: TabView;
  methods: PayMethod[];
  // tap every note handed over instead of picking the likely one
  cashNotes: boolean;
  busy: boolean;
  // cashier and owner can answer a cancel when nobody is on the counter tablet, and take things off the bill
  canAnswer: boolean;
  onPay: (m: PayMethod | null, total: number) => Promise<void>;
  onClose: () => void;
}) {
  const [method, setMethod] = useState<PayMethod | null>(null);
  // "exact" follows the bill, a note stays what was tapped, typed is what is in the box
  const [pick, setPick] = useState<{ kind: "exact" } | { kind: "note"; n: number } | null>(null);
  const [typed, setTyped] = useState("");
  // how many of each note, in the order they were tapped
  const [notes, setNotes] = useState<Map<number, number>>(new Map());
  const counted = [...notes].reduce((s, [n, c]) => s + n * c, 0);
  const total = billOf(tab.lines);
  // the totals the cashier has looked at, so a change underneath them is not paid by accident
  // their own take off or yes to a cancel adds the new total here, anything else moving the bill does not
  const [seen, setSeen] = useState([total]);
  const [off, setOff] = useState<Line | null>(null);
  const [counting, setCounting] = useState(false);
  // a second tap in the same moment would get past the busy flag, which is only set after render
  const sent = useRef(false);
  const byPiece = tab.lines.filter((l) => l.pieces > 0 && l.status === "served" && l.qty + l.unused > 0);
  const waiting = tab.lines.filter((l) => l.status === "queued" || l.status === "ready").length;
  const given = typed ? Number(typed) : pick?.kind === "exact" ? total : pick ? pick.n : counted > 0 ? counted : null;
  const change = given !== null ? given - total : null;
  const moved = !seen.includes(total);

  async function pay(m: PayMethod | null) {
    if (sent.current || busy) return;
    sent.current = true;
    try {
      await onPay(m, total);
    } finally {
      sent.current = false;
    }
  }

  if (off) {
    // the line may have been paid or changed by someone else since the tap, so look it up again
    const rows = tab.lines.filter((l) => l.status === "served" && l.qty > 0 && lineKey(l) === lineKey(off));
    return (
      <TakeOff
        name={off.name}
        rows={rows}
        onDone={(gone) => {
          setSeen([total, total - off.unitPrice * gone]);
          setOff(null);
        }}
        onClose={() => setOff(null)}
      />
    );
  }

  return (
    <Sheet title={`${tableName(tab.label, tab.kind)} ငွေရှင်းမယ်`} onClose={onClose} width={980}>
      {/* side by side on a tablet, so a long bill never pushes the pay buttons off the screen */}
      <div className="md:grid md:grid-cols-2 md:items-start md:gap-6">
        <div>
          {byPiece.length > 0 && (
            <div className="mb-3 rounded border-2 border-ink px-3 py-2">
              <p className="leading-[1.8] font-bold">သုံးတာ အရင်ရေပါ၊ ပြီးမှ ငွေရှင်းပါ</p>
              {byPiece.map((l) => (
                <UsedCount key={l.id} l={l} name onBusy={setCounting} onCount={(n) => !moved && setSeen([total, total - l.unitPrice * (l.qty - n)])} />
              ))}
            </div>
          )}
          <BillLines lines={tab.lines} onPick={canAnswer ? setOff : undefined} />
          {canAnswer && tab.lines.some((l) => l.status === "served" && l.qty > 0) && (
            <p className="mt-1 text-[13px] leading-[1.8] text-mut">ဘီလ်ကနေ ဖယ်ချင်ရင် အမယ်ကို နှိပ်ပါ</p>
          )}
          <Link
            href={`/receipt/${tab.tabId}`}
            className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded border border-line2 font-semibold whitespace-nowrap"
          >
            <Icon name="receipt" size={20} />
            ဘီလ် ထုတ်မယ်
          </Link>
        </div>

        <div className="max-md:mt-4 md:sticky md:top-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-t-2 border-ink pt-3 md:border-t-0 md:pt-0">
            <span className="text-lg font-semibold">စုစုပေါင်း</span>
            <b className="num text-3xl break-all">{kyat(total)} ကျပ်</b>
          </div>

          {moved && (
            <div ref={intoView} className="mt-4 scroll-mb-32 rounded bg-alert px-4 py-3 text-white">
              <p className="flex items-start gap-2 leading-[1.8] font-semibold">
                <Icon name="alert" size={22} className="mt-1 shrink-0" />
                ဘီလ် ပြောင်းသွားပြီ။ ပြန်စစ်ပါ
              </p>
              <button
                onClick={() => setSeen([total])}
                className="mt-2 min-h-12 rounded bg-white px-5 font-bold whitespace-nowrap text-ink transition-transform active:scale-[0.97]"
              >
                စစ်ပြီးပြီ
              </button>
            </div>
          )}

          {waiting > 0 ? (
            <div className="mt-4 rounded bg-alert px-4 py-3 text-white">
              <p className="flex items-start gap-2 leading-[1.8] font-semibold">
                <Icon name="hourglass" size={22} className="mt-1" />
                မပေးရသေးတာ {waiting} ခု ကျန်သေးတယ်။ စားပွဲကို အရင်ပေးပါ၊ ဒါမှမဟုတ် ဖျက်ပါ
              </p>
              <ul className="mt-2 space-y-1.5">
                {tab.lines
                  .filter((l) => l.status === "queued" || l.status === "ready")
                  .map((l) => (
                    <Blocking key={l.id} l={l} canAnswer={canAnswer} onCut={(n) => setSeen([total, total - l.unitPrice * n])} />
                  ))}
              </ul>
            </div>
          ) : total === 0 ? (
            // opened by mistake or everything got cancelled, nothing to take
            <div className="mt-4">
              <button
                onClick={() => pay(null)}
                disabled={busy || counting}
                className="flex min-h-16 w-full items-center justify-center gap-2.5 rounded bg-brand px-4 text-xl font-bold text-white active:scale-[0.98] disabled:bg-line disabled:text-faint"
              >
                <Icon name={busy ? "hourglass" : "checkCircle"} size={24} />
                {busy ? "ပိတ်နေတယ်..." : "ရှင်းစရာ မရှိဘူး၊ ပိတ်မယ်"}
              </button>
            </div>
          ) : (
            <>
              <p className="mt-5 mb-2 font-semibold text-mut">ဘာနဲ့ ရှင်းလဲ</p>
              <MethodButtons
                methods={methods}
                value={method?.id ?? null}
                onPick={(m) => {
                  setMethod(m);
                  if (!m.cash) {
                    setPick(null);
                    setTyped("");
                    setNotes(new Map());
                  }
                }}
              />

              {method?.cash && cashNotes && (
                <div ref={intoView} className="anim-in mt-4 scroll-mb-32 rounded border border-line bg-canvas p-3">
                  {/* the sums sit above the notes and keep their space, so a note never moves between two taps */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-lg">
                      ပေးတာ <b className="num">{kyat(given ?? 0)}</b> ကျပ်
                    </span>
                    <button
                      disabled={!counted && !pick}
                      onClick={() => {
                        setNotes(new Map());
                        setPick(null);
                      }}
                      className="flex min-h-12 items-center gap-1.5 rounded border border-line2 bg-white px-3.5 font-semibold whitespace-nowrap disabled:opacity-40"
                    >
                      <Icon name="undo" size={18} />
                      ပြန်စမယ်
                    </button>
                  </div>
                  <div className="mt-2 mb-3 flex min-h-16 flex-col justify-center">
                    {given === null ? <p className="px-1 leading-[1.8] font-semibold text-mut">ပေးတဲ့ ပိုက်ဆံကို တစ်ရွက်ချင်း နှိပ်ပါ</p> : <Change change={change} still />}
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {NOTES.map((n) => {
                      const c = notes.get(n) ?? 0;
                      return (
                        <button
                          key={n}
                          onClick={() => {
                            setPick(null);
                            setNotes((cur) => new Map(cur).set(n, (cur.get(n) ?? 0) + 1));
                          }}
                          className={`num relative flex min-h-14 items-center justify-center rounded border-2 px-2 text-lg font-bold whitespace-nowrap transition-transform active:scale-[0.95] ${
                            c ? "border-ink bg-ink text-white" : "border-line2 bg-white"
                          }`}
                        >
                          {kyat(n)}
                          {c > 0 && <span className="absolute -top-2.5 -right-2 rounded-full border-2 border-ink bg-white px-2 text-[15px] leading-[1.8] text-ink">×{c}</span>}
                        </button>
                      );
                    })}
                    <button
                      onClick={() => {
                        setNotes(new Map());
                        setPick({ kind: "exact" });
                      }}
                      className={`flex min-h-14 items-center justify-center rounded border-2 px-2 font-bold whitespace-nowrap transition-transform active:scale-[0.95] ${
                        pick?.kind === "exact" ? "border-ink bg-ink text-white" : "border-line2 bg-white"
                      }`}
                    >
                      အကွက်တိ
                    </button>
                  </div>
                </div>
              )}

              {method?.cash && !cashNotes && (
                <div ref={intoView} className="anim-in mt-4 scroll-mb-32 rounded border border-line bg-canvas p-3">
                  <p className="mb-2 font-semibold text-mut">ဘယ်လောက် ပေးလဲ</p>
                  <div className="flex flex-wrap gap-2">
                    {[total, ...likelyNotes(total)].map((n) => {
                      const on = !typed && (n === total ? pick?.kind === "exact" : pick?.kind === "note" && pick.n === n);
                      return (
                        <button
                          key={n}
                          onClick={() => {
                            setTyped("");
                            setPick(n === total ? { kind: "exact" } : { kind: "note", n });
                          }}
                          className={`num flex min-h-12 items-center rounded border-2 px-4 text-lg font-bold whitespace-nowrap transition-transform active:scale-[0.97] ${
                            on ? "border-ink bg-ink text-white" : "border-line2 bg-white"
                          }`}
                        >
                          {n === total ? "အကွက်တိ" : kyat(n)}
                        </button>
                      );
                    })}
                    <input
                      inputMode="numeric"
                      enterKeyHint="done"
                      placeholder="တခြား"
                      value={typed}
                      onChange={(e) => {
                        // digits only, and short enough to stay an exact number
                        const digits = e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 9);
                        setTyped(digits);
                        if (digits) setPick(null);
                      }}
                      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                      className={`num min-h-12 w-32 rounded border-2 bg-white px-3 text-lg leading-[1.8] font-bold outline-none placeholder:font-normal focus:border-ink ${
                        typed ? "border-ink" : "border-line2"
                      }`}
                    />
                  </div>
                  <Change change={change} />
                </div>
              )}

              {/* stays in view when the cash part makes the sheet scroll. before that it would only cover the choices */}
              <div className={`mt-4 bg-white ${method ? "sticky -bottom-5 pt-3 pb-5 max-md:-mx-5 max-md:border-t max-md:border-line max-md:px-5 md:bottom-0 md:pt-0 md:pb-0" : ""}`}>
                <button
                  onClick={() => method && pay(method)}
                  disabled={!method || busy || counting || moved || (change !== null && change < 0)}
                  className="flex min-h-16 w-full items-center justify-center gap-2.5 rounded bg-brand px-4 text-xl font-bold text-white transition-transform active:scale-[0.98] disabled:bg-line disabled:text-faint"
                >
                  <Icon name={busy ? "hourglass" : "checkCircle"} size={24} />
                  {busy ? "ပိတ်နေတယ်..." : method ? `${method.name}နဲ့ ရှင်းပြီး ပိတ်မယ်` : "ဘာနဲ့ ရှင်းလဲ အရင်ရွေးပါ"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </Sheet>
  );
}

// still: in a box that keeps its place, no margin and no pop
function Change({ change, still = false }: { change: number | null; still?: boolean }) {
  if (change === null) return null;
  if (change === 0)
    return still ? <p className="rounded bg-white px-4 py-2 text-lg leading-[1.8] font-semibold">အကွက်တိပဲ၊ ပြန်အမ်းစရာ မရှိဘူး</p> : null;
  return change > 0 ? (
    <p className={`flex flex-wrap items-baseline justify-between gap-x-3 rounded bg-white px-4 py-2 ${still ? "" : "anim-pop mt-3"}`}>
      <span className="text-lg font-semibold">ပြန်အမ်းရမယ်</span>
      <b className="num text-3xl break-all">{kyat(change)} ကျပ်</b>
    </p>
  ) : (
    <p className={`rounded bg-alert px-4 py-2 leading-[1.8] font-semibold text-white ${still ? "" : "mt-3"}`}>
      ငွေ မလောက်ဘူး။ <span className="num">{kyat(-change)}</span> ကျပ် လိုသေးတယ်
    </p>
  );
}

// quick reasons so the cashier mostly taps. the text box is the same field, so a chip can be edited
const REASONS = ["မှားပေးမိတယ်", "ဖိတ်ကျသွားတယ်", "မကောင်းလို့ ပြန်လာတယ်"];

function TakeOff({ name, rows, onDone, onClose }: { name: string; rows: Line[]; onDone: (gone: number) => void; onClose: () => void }) {
  const { toast } = useFeedback();
  const have = rows.reduce((s, l) => s + l.qty, 0);
  const [qty, setQty] = useState(1);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const left = Math.min(qty, have);
  const ready = have > 0 && why.trim().length > 0;

  async function go() {
    if (!ready || busy) return;
    setBusy(true);
    let gone = 0;
    const done: number[] = [];
    let failed = false;
    try {
      // one ordered line at a time, the same dish from two rounds is two lines on the server
      for (const l of rows) {
        const n = Math.min(l.qty, left - gone);
        if (n <= 0) break;
        const r = await act<{ cancelId: number }>({ type: "takeOff", lineId: l.id, qty: n, why: why.trim() });
        done.push(r.cancelId);
        gone += n;
      }
    } catch {
      failed = true;
    }
    // what did go off still gets its undo, even when a later line failed
    if (done.length) {
      toast(`${name} ${gone} ခု ဘီလ်ကနေ ဖယ်ပြီးပြီ`, {
        kind: "info",
        icon: "trash",
        action: {
          label: "ပြန်ထည့်",
          run: () =>
            Promise.all(done.map((cancelId) => act({ type: "undoTakeOff", cancelId })))
              .then(() => toast(`${name} ဘီလ်ထဲ ပြန်ထည့်ပြီးပြီ`))
              .catch(() => toast("ပြန်မထည့်ရသေးဘူး", { kind: "alert" })),
        },
      });
    }
    if (failed) toast("မဖယ်ရသေးဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
    // part of it may have gone through before the failure, the bill on screen shows what is true
    onDone(gone);
  }

  return (
    <Sheet title="ဘီလ်ကနေ ဖယ်မယ်" onClose={onClose} width={520}>
      <p className="text-lg leading-[1.8] font-bold break-words">{name}</p>
      {have === 0 ? (
        <p className="mt-3 leading-[1.8]">ဖယ်စရာ မကျန်တော့ဘူး</p>
      ) : (
        <>
          {have > 1 && (
            <div className="mt-3 flex items-center gap-3">
              <span className="font-semibold">ဘယ်နှစ်ခု ဖယ်မလဲ</span>
              <button
                onClick={() => setQty(Math.max(1, left - 1))}
                aria-label="လျှော့မယ်"
                className="flex h-12 w-12 items-center justify-center rounded border-2 border-line2 transition-transform active:scale-[0.95]"
              >
                <Icon name="minus" size={22} />
              </button>
              <span className="num w-8 text-center text-2xl font-bold">{left}</span>
              <button
                onClick={() => setQty(Math.min(have, left + 1))}
                aria-label="တိုးမယ်"
                className="flex h-12 w-12 items-center justify-center rounded border-2 border-line2 transition-transform active:scale-[0.95]"
              >
                <Icon name="plus" size={22} />
              </button>
            </div>
          )}

          <p className="mt-5 mb-2 font-semibold text-mut">ဘာကြောင့်လဲ</p>
          <div className="flex flex-wrap gap-2">
            {REASONS.map((r) => (
              <button
                key={r}
                onClick={() => setWhy(r)}
                aria-pressed={why === r}
                className={`min-h-12 rounded border-2 px-3 font-semibold transition-transform active:scale-[0.97] ${
                  why === r ? "border-ink bg-ink text-white" : "border-line2 bg-white"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <input
            value={why}
            onChange={(e) => setWhy(e.target.value.slice(0, 120))}
            placeholder="တခြားအကြောင်း ရိုက်ပါ"
            className="mt-2 min-h-12 w-full rounded border-2 border-line2 bg-white px-3 leading-[1.8] outline-none focus:border-ink"
          />

          <p className="mt-4 flex items-start gap-2 leading-[1.8] font-semibold text-cancel">
            <Icon name="alert" size={22} className="mt-1 shrink-0" />
            ဘယ်သူ ဖယ်တယ်ဆိုတာ ဆိုင်ရှင် မြင်ရမယ်
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={onClose} className="min-h-14 flex-1 rounded border-2 border-line2 px-4 font-semibold whitespace-nowrap">
              မဖယ်တော့ဘူး
            </button>
            <button
              onClick={go}
              disabled={!ready || busy}
              className="flex min-h-14 flex-[2] items-center justify-center gap-2 rounded bg-cancel px-4 text-lg font-bold whitespace-nowrap text-white transition-transform active:scale-[0.98] disabled:bg-line disabled:text-faint"
            >
              <Icon name={busy ? "hourglass" : "trash"} size={22} />
              {busy ? "ဖယ်နေတယ်..." : `${left} ခု ဖယ်မယ်`}
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

export function reopenError(e: unknown) {
  if (e instanceof ActError && e.code === "table_taken") return "ဒီစားပွဲမှာ တခြားလူ ထိုင်နေပြီ။ ပြန်ဖွင့်လို့ မရဘူး";
  if (e instanceof ActError && e.code === "too_old") return "ဒီနေ့ဘီလ် မဟုတ်ဘူး။ ပြန်ဖွင့်လို့ မရဘူး";
  return "ပြန်မဖွင့်ရသေးဘူး။ ပြန်နှိပ်ပါ";
}

function Blocking({ l, canAnswer, onCut }: { l: Line; canAnswer: boolean; onCut: (qty: number) => void }) {
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  async function answer(accept: boolean) {
    if (!l.cancelId || busy) return;
    setBusy(true);
    try {
      await act({ type: "decideCancel", cancelId: l.cancelId, accept });
      // a change can move the total either way, so the bill asks to be checked again
      if (accept && !l.changing) onCut(l.pendingCancel);
      toast(accept ? `${l.name} ${l.changing ? "ပြောင်း" : "ဖျက်"}ပြီးပြီ` : `${l.name} ${l.changing ? "အရင်အတိုင်း" : "ဘီလ်ထဲ"} ကျန်မယ်`);
    } catch {
      toast("မဖြေရသေးဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
    } finally {
      setBusy(false);
    }
  }
  return (
    <li className="flex flex-wrap items-center gap-2 rounded bg-white px-3 py-1.5 text-ink">
      <span className="num font-bold">{l.qty}</span>
      <span className="min-w-0 flex-1 basis-28 leading-[1.8] font-semibold break-words">{l.name}</span>
      <StatusPill l={l} />
      {canAnswer && l.cancelId && (
        <span className="flex w-full gap-1.5">
          <button onClick={() => answer(false)} disabled={busy} className="min-h-12 flex-1 rounded border border-line2 px-3 font-semibold">
            {l.changing ? "လုပ်ပြီးသား၊ မပြောင်းနဲ့" : "လုပ်ပြီးသား၊ မဖျက်နဲ့"}
          </button>
          <button onClick={() => answer(true)} disabled={busy} className={`min-h-12 flex-1 rounded px-3 font-semibold text-white ${l.changing ? "bg-ink" : "bg-cancel"}`}>
            {l.changing ? "ပြောင်းမယ်" : "ဖျက်မယ်"}
          </button>
        </span>
      )}
    </li>
  );
}
