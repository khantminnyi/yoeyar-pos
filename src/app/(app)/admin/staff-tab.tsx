"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { useFeedback } from "@/components/toast";
import { ActError } from "@/lib/live";
import { roleName } from "@/lib/my";
import type { AdminView, EditStaff } from "@/lib/admin";
import type { Role } from "@/lib/auth";
import { useBack, useDiscard } from "./guard";
import { Banner, box, btn, digits, errorText, field, FieldError, focusField, onEnter, pick, primary, send, wrong } from "./shared";

const noPins = "ဆိုင် ဝိုင်ဖိုင်နဲ့ ချိတ်ထားမှ လျှို့ဝှက်နံပါတ်တွေ မြင်ရမယ်";

export function StaffTab({ data }: { data: AdminView }) {
  const [editing, setEditing] = useState<{ start: EditStaff; current?: string } | null>(null);
  const owners = data.staff.filter((s) => s.role === "owner" && s.active).length;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      {data.staff.every((s) => !s.pin) && <p className="mb-3 text-[14px] leading-[1.8] text-mut">{noPins}</p>}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {data.staff.map((s) => (
          <button
            key={s.id}
            onClick={() => setEditing({ start: { id: s.id, name: s.name, role: s.role, active: s.active, canClose: s.canClose, tableIds: s.tableIds }, current: s.pin })}
            className={`flex min-h-12 items-center gap-3 rounded border border-line bg-white px-4 py-2.5 text-left transition-transform active:scale-[0.98] ${s.active ? "" : "opacity-55"}`}
          >
            <Icon name="user" size={20} className="shrink-0 text-mut" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{s.name}</span>
              <span className="block text-[15px] text-mut">{s.active ? roleName[s.role] : "အလုပ်ထွက်သွားပြီ"}</span>
            </span>
            {s.pin && <span className="num rounded bg-canvas px-2 font-bold tracking-widest">{s.pin}</span>}
            <Icon name="edit" size={16} className="shrink-0 text-mut" />
          </button>
        ))}
        <button onClick={() => setEditing({ start: { name: "", role: "waiter", active: true, canClose: false, tableIds: [] } })} className={`${btn} border-dashed py-2.5`}>
          <Icon name="plus" size={16} />
          ဝန်ထမ်းအသစ်
        </button>
      </div>
      {editing && <StaffSheet tables={data.tables} key={editing.start.id ?? "new"} start={editing.start} current={editing.current} me={data.meId} lastOwner={owners <= 1} onClose={() => setEditing(null)} />}
    </div>
  );
}

function StaffSheet({
  tables,
  start,
  current,
  me,
  lastOwner,
  onClose,
}: {
  tables: AdminView["tables"];
  start: EditStaff;
  current?: string;
  me: number;
  lastOwner: boolean;
  onClose: () => void;
}) {
  const { toast, confirm } = useFeedback();
  const discard = useDiscard();
  const [s, setS] = useState<EditStaff>(start);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<{ field: "name" | "pin" | null; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  const mine = s.tableIds ?? [];
  const changed = mine.join() !== (start.tableIds ?? []).join() || s.name !== start.name || s.role !== start.role || s.canClose !== start.canClose || pin !== "";
  const self = start.id === me;
  const isOwner = start.role === "owner" && start.active;
  const cantLeave = self || (isOwner && lastOwner);

  async function close() {
    if (changed && !(await discard())) return;
    onClose();
  }
  useBack(true, close);

  async function write(next: EditStaff, ok: string) {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      await send({ type: "staff", staff: { ...next, pin: pin || undefined } });
      toast(ok);
      onClose();
    } catch (e) {
      const code = e instanceof ActError ? e.code : "";
      setErr({ field: code === "bad_pin" ? "pin" : code === "no_name" || code === "too_long" ? "name" : null, text: errorText(e) });
      setBusy(false);
    }
  }

  async function leave() {
    const ok = await confirm({
      title: `${start.name} ကို ထွက်သွားပြီလို့ မှတ်မလား`,
      body: "လျှို့ဝှက်နံပါတ်နဲ့ ဝင်လို့ မရတော့ဘူး။ အရင်အော်ဒါတွေ ဒီအတိုင်းပဲ။ အလုပ်ပြန်ဝင်လာရင် ပြန်ထည့်လို့ရတယ်။",
      ok: "မှတ်မယ်",
      danger: true,
      icon: "ban",
    });
    if (ok) await write({ ...s, active: false }, "မှတ်ပြီးပြီ");
  }

  return (
    <Sheet title={start.id ? `${start.name} ကို ပြင်မယ်` : "ဝန်ထမ်းအသစ်"} onClose={close} width={620}>
      <div ref={root} className="space-y-4">
        {err && !err.field && <Banner text={err.text} />}
        <label className="block">
          <span className="mb-1 block text-[14px] text-mut">နာမည်</span>
          <input
            autoFocus={!start.id}
            value={s.name}
            enterKeyHint="next"
            onChange={(e) => setS({ ...s, name: e.target.value })}
            onKeyDown={(e) => onEnter(e, () => focusField(root.current, "pin"))}
            className={`${field} ${err?.field === "name" ? wrong : ""}`}
          />
          {err?.field === "name" && <FieldError text={err.text} />}
        </label>
        <div>
          <span className="mb-1 block text-[14px] text-mut">တာဝန်</span>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(roleName) as Role[]).map((r) => (
              <button key={r} onClick={() => setS({ ...s, role: r })} className={`${btn} ${pick(s.role === r)}`}>
                {roleName[r]}
              </button>
            ))}
          </div>
        </div>
        <label className="block" data-field="pin">
          <span className="mb-1 block text-[14px] text-mut">{start.id ? "လျှို့ဝှက်နံပါတ် အသစ် (မပြောင်းချင်ရင် အလွတ်ထားခဲ့)" : "လျှို့ဝှက်နံပါတ် (ဂဏန်း 4 လုံး)"}</span>
          <input
            value={pin}
            inputMode="numeric"
            enterKeyHint="done"
            onChange={(e) => setPin(digits(e.target.value, 4))}
            onKeyDown={(e) => onEnter(e, () => write(s, "သိမ်းပြီးပြီ"))}
            className={`${box} num w-40 tracking-[0.4em] ${err?.field === "pin" ? wrong : ""}`}
          />
          {current && <span className="mt-1 block text-[14px] text-mut">အခု နံပါတ် <span className="num font-bold">{current}</span></span>}
          {start.id && !current && <span className="mt-1 block text-[14px] leading-[1.8] text-mut">{noPins}</span>}
          {err?.field === "pin" && <FieldError text={err.text} />}
        </label>
        {s.role === "waiter" && (
          <div>
            <div className="mb-1 flex min-h-12 flex-wrap items-center justify-between gap-2">
              <span className="text-[14px] text-mut">သူ့စားပွဲတွေ</span>
              {mine.length > 0 && (
                <button onClick={() => setS({ ...s, tableIds: [] })} className={btn}>
                  <Icon name="x" size={16} />
                  ရွေးတာ ဖြုတ်မယ်
                </button>
              )}
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(52px,1fr))] gap-1.5">
              {tables.map((t) => {
                const on = mine.includes(t.id);
                return (
                  <button
                    key={t.id}
                    aria-pressed={on}
                    // kept in table order, so taking one off and putting it back isn't a change
                    onClick={() => setS({ ...s, tableIds: tables.filter((x) => (x.id === t.id ? !on : mine.includes(x.id))).map((x) => x.id) })}
                    className={`num min-h-12 rounded border text-lg font-bold ${on ? "border-ink bg-ink text-white" : "border-line2 bg-white"}`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[14px] leading-[1.8] text-mut">မရွေးထားရင် စားပွဲ အကုန်မြင်ရမယ်</p>
          </div>
        )}
        {s.role !== "owner" && (
          <div>
            <button onClick={() => setS({ ...s, canClose: !s.canClose })} className={`${btn} ${pick(s.canClose)}`}>
              <Icon name={s.canClose ? "check" : "x"} size={16} />
              စားပွဲပိတ်ခွင့် {s.canClose ? "ရှိတယ်" : "မရှိဘူး"}
            </button>
            <p className="mt-1 text-[14px] leading-[1.8] text-mut">ရှိရင် ဒီလူ ငွေရှင်းပြီး စားပွဲ ပိတ်လို့ရမယ်။</p>
          </div>
        )}
        {start.id && start.active && (
          <div className="border-t border-line pt-3">
            <button disabled={busy || cantLeave} onClick={leave} className={`${btn} !border-ink`}>
              <Icon name="trash" size={16} />
              ထွက်သွားပြီလို့ မှတ်မယ်
            </button>
            {cantLeave && (
              <p className="mt-1 text-[14px] leading-[1.8] text-mut">{self ? "ကိုယ့်ကိုယ်ကို ထွက်သွားပြီလို့ မှတ်လို့ မရဘူး" : "ဆိုင်ရှင် တစ်ယောက်တော့ ရှိရမယ်"}</p>
            )}
          </div>
        )}
        {start.id && !start.active && (
          <div className="border-t border-line pt-3">
            <p className="mb-2 text-[14px] leading-[1.8] text-mut">အလုပ်ထွက်သွားပြီ၊ လျှို့ဝှက်နံပါတ်နဲ့ ဝင်လို့ မရဘူး</p>
            <button disabled={busy} onClick={() => write({ ...s, active: true }, "ပြန်ထည့်ပြီးပြီ")} className={btn}>
              <Icon name="user" size={16} />
              ပြန်ဝင်လာပြီ
            </button>
          </div>
        )}
        <div className="flex justify-end pt-1">
          <button disabled={busy} onClick={() => write(s, "သိမ်းပြီးပြီ")} className={primary}>
            <Icon name="check" size={18} />
            သိမ်းမယ်
          </button>
        </div>
      </div>
    </Sheet>
  );
}
