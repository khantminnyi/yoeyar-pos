"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { Offline } from "@/components/offline";
import { Sheet } from "@/components/sheet";
import { act, ActError, useLive } from "@/lib/live";
import { kyat, roleName, stationName } from "@/lib/my";
import type { AdminView, EditGroup, EditItem, EditStaff } from "@/lib/admin";
import type { Role } from "@/lib/auth";
import type { Station } from "@/lib/shop";

const send = <T = Record<string, unknown>>(body: Record<string, unknown>) => act<T>(body, "/api/admin");

const errors: Record<string, string> = {
  no_name: "နာမည် ထည့်ပါ",
  bad_price: "ဈေး မှားနေတယ်",
  empty_group: "ရွေးစရာ မပါတဲ့ အုပ်စု ရှိနေတယ်",
  two_defaults: "တစ်ခုပဲ ရွေးရတဲ့ အုပ်စုမှာ ပုံမှန် တစ်ခုပဲ ထားပါ",
  not_empty: "အထဲမှာ အမယ်တွေ ရှိသေးလို့ ဖျက်မရဘူး",
  last_owner: "ပိုင်ရှင် တစ်ယောက်တော့ ရှိရမယ်",
  bad_pin: "PIN က ဂဏန်း 4 လုံး ဖြစ်ရမယ်",
  table_busy: "နောက်ဆုံးစားပွဲမှာ အော်ဒါရှိနေလို့ ဖြုတ်မရဘူး",
};
const errorText = (e: unknown) => (e instanceof ActError && errors[e.code]) || "မရဘူး။ ပြန်စမ်းပါ";

const field = "w-full rounded border border-line2 bg-white px-3 py-1.5 leading-[1.9] outline-none focus:border-brand";
const btn = "flex items-center justify-center gap-1.5 rounded border border-line2 bg-white px-3 py-1.5 font-semibold disabled:opacity-50";
const primary = "flex items-center justify-center gap-1.5 rounded bg-brand px-5 py-1.5 font-bold text-white disabled:opacity-50";

type Tab = "menu" | "notes" | "staff" | "tables";
const tabs: [Tab, string][] = [
  ["menu", "မီနူး"],
  ["notes", "မှတ်ချက်ခလုတ်"],
  ["staff", "ဝန်ထမ်း"],
  ["tables", "စားပွဲ"],
];

export default function AdminPage() {
  const { data, online } = useLive<AdminView>("/api/admin");
  const [tab, setTab] = useState<Tab>("menu");

  return (
    <main className="flex h-full flex-col">
      <Offline online={online} />
      <header className="flex items-center gap-4 border-b border-line bg-white px-4">
        <Link href="/tables" className="flex items-center gap-1.5 py-2.5 font-semibold text-mut">
          <Icon name="back" size={18} />
          စားပွဲတွေ
        </Link>
        <nav className="flex">
          {tabs.map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`px-4 py-2.5 font-semibold ${tab === k ? "text-ink shadow-[inset_0_-3px_0_var(--color-brand)]" : "text-mut"}`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>
      {data && tab === "menu" && <MenuTab data={data} />}
      {data && tab === "notes" && <NotesTab data={data} />}
      {data && tab === "staff" && <StaffTab data={data} />}
      {data && tab === "tables" && <TablesTab data={data} />}
    </main>
  );
}

function MenuTab({ data }: { data: AdminView }) {
  const [catId, setCatId] = useState<number | null>(data.categories[0]?.id ?? null);
  const [editing, setEditing] = useState<EditItem | null>(null);
  const [catSheet, setCatSheet] = useState<null | { id?: number; name: string; station: Station }>(null);
  const cat = data.categories.find((c) => c.id === catId);
  const items = data.items.filter((i) => i.categoryId === catId);

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[230px_320px_1fr]">
      <section className="flex min-h-0 flex-col border-r border-line bg-white">
        <div className="min-h-0 flex-1 overflow-y-auto">
          {data.categories.map((c) => (
            <button
              key={c.id}
              onClick={() => (c.id === catId ? setCatSheet(c) : (setCatId(c.id), setEditing(null)))}
              className={`flex w-full items-center justify-between border-b border-line px-4 py-2 text-left ${
                c.id === catId ? "bg-brand-light" : ""
              }`}
            >
              <span>
                <span className="block font-semibold">{c.name}</span>
                <span className="block text-[13px] text-mut">{stationName[c.station]}</span>
              </span>
              {c.id === catId && <Icon name="edit" size={16} className="text-mut" />}
            </button>
          ))}
        </div>
        <button onClick={() => setCatSheet({ name: "", station: "food" })} className={`${btn} m-3`}>
          <Icon name="plus" size={16} />
          အမျိုးအစားအသစ်
        </button>
      </section>

      <section className="flex min-h-0 flex-col border-r border-line">
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {items.map((it, i) => (
            <div
              key={it.id}
              className={`mb-1.5 flex items-center rounded border bg-white ${editing?.id === it.id ? "border-brand" : "border-line"}`}
            >
              <button onClick={() => setEditing(it)} className="min-w-0 flex-1 px-3 py-1.5 text-left">
                <span className={`flex items-center gap-1.5 font-semibold ${it.active ? "" : "text-mut line-through"}`}>
                  {it.popular && <Icon name="star" size={14} className="text-brand" />}
                  {it.name}
                </span>
                <span className="flex items-center gap-2 text-[13px] text-mut">
                  <span className="num">{kyat(it.price)}</span>
                  {!it.active && (
                    <span className="flex items-center gap-1">
                      <Icon name="eyeOff" size={13} />
                      ဖျောက်ထားတယ်
                    </span>
                  )}
                </span>
              </button>
              <div className="flex flex-col border-l border-line">
                <button disabled={i === 0} onClick={() => send({ type: "moveItem", id: it.id, dir: -1 })} className="px-2 py-1 disabled:opacity-25" aria-label="အပေါ်ရွှေ့">
                  <Icon name="up" size={16} />
                </button>
                <button
                  disabled={i === items.length - 1}
                  onClick={() => send({ type: "moveItem", id: it.id, dir: 1 })}
                  className="px-2 py-1 disabled:opacity-25"
                  aria-label="အောက်ရွှေ့"
                >
                  <Icon name="down" size={16} />
                </button>
              </div>
            </div>
          ))}
          {cat && items.length === 0 && <p className="py-6 text-center text-mut">အမယ် မရှိသေးဘူး</p>}
        </div>
        {cat && (
          <button
            onClick={() => setEditing({ categoryId: cat.id, name: "", price: 0, parcelExtra: 0, popular: false, active: true, groups: [] })}
            className={`${btn} m-3`}
          >
            <Icon name="plus" size={16} />
            အမယ်အသစ်
          </button>
        )}
      </section>

      <section className="min-h-0 overflow-y-auto">
        {editing ? (
          <ItemForm
            key={editing.id ?? "new"}
            start={editing}
            categories={data.categories}
            onSaved={setEditing}
          />
        ) : (
          <p className="py-16 text-center text-mut">ဘယ်ဘက်က အမယ်တစ်ခု နှိပ်ပြီး ပြင်ပါ</p>
        )}
      </section>

      {catSheet && (
        <CategorySheet
          start={catSheet}
          onClose={() => setCatSheet(null)}
          onDeleted={() => {
            setCatSheet(null);
            setCatId(data.categories.find((c) => c.id !== catSheet.id)?.id ?? null);
          }}
          onSaved={(id) => {
            setCatSheet(null);
            setCatId(id);
          }}
        />
      )}
    </div>
  );
}

function StationPick({ value, onChange }: { value: Station; onChange: (s: Station) => void }) {
  return (
    <div className="flex gap-2">
      {(["food", "drink"] as const).map((s) => (
        <button
          key={s}
          onClick={() => onChange(s)}
          className={`rounded border px-3 py-1.5 font-semibold ${value === s ? "border-brand bg-brand-light" : "border-line2 bg-white"}`}
        >
          {stationName[s]}
        </button>
      ))}
    </div>
  );
}

function CategorySheet({
  start,
  onClose,
  onSaved,
  onDeleted,
}: {
  start: { id?: number; name: string; station: Station };
  onClose: () => void;
  onSaved: (id: number) => void;
  onDeleted: () => void;
}) {
  const [name, setName] = useState(start.name);
  const [station, setStation] = useState(start.station);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    try {
      const r = await send({ type: "category", id: start.id, name, station });
      onSaved(r.id as number);
    } catch (e) {
      setErr(errorText(e));
    }
  }

  async function remove() {
    try {
      await send({ type: "deleteCategory", id: start.id });
      onDeleted();
    } catch (e) {
      setErr(errorText(e));
    }
  }

  return (
    <Sheet title={start.id ? "အမျိုးအစား ပြင်မယ်" : "အမျိုးအစားအသစ်"} onClose={onClose}>
      <div className="space-y-3">
        {err && <p className="rounded bg-alert px-3 py-2 font-semibold text-white">{err}</p>}
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="ဥပမာ ခေါက်ဆွဲ" className={field} />
        <div>
          <p className="mb-1 text-[14px] text-mut">ဘယ်ကောင်တာကို ပို့မလဲ</p>
          <StationPick value={station} onChange={setStation} />
        </div>
        <div className="flex gap-2 pt-2">
          {start.id && (
            <button onClick={remove} className={`${btn} text-cancel`}>
              <Icon name="trash" size={16} />
              ဖျက်မယ်
            </button>
          )}
          <div className="flex-1" />
          <button onClick={save} className={primary}>
            <Icon name="check" size={18} />
            သိမ်းမယ်
          </button>
        </div>
      </div>
    </Sheet>
  );
}

function ItemForm({
  start,
  categories,
  onSaved,
}: {
  start: EditItem;
  categories: AdminView["categories"];
  onSaved: (it: EditItem) => void;
}) {
  const [it, setIt] = useState<EditItem>(start);
  const [price, setPrice] = useState(start.id ? String(start.price) : "");
  const [parcel, setParcel] = useState(start.parcelExtra ? String(start.parcelExtra) : "");
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const patch = (p: Partial<EditItem>) => {
    setSaved(false);
    setIt((cur) => ({ ...cur, ...p }));
  };
  const setGroup = (gi: number, g: EditGroup | null) =>
    patch({ groups: g ? it.groups.map((x, i) => (i === gi ? g : x)) : it.groups.filter((_, i) => i !== gi) });

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const r = await send<{ item: EditItem }>({ type: "item", item: { ...it, price: Number(price || 0), parcelExtra: Number(parcel || 0) } });
      setIt(r.item);
      setSaved(true);
      onSaved(r.item);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 p-5">
      <div className="grid grid-cols-[1fr_150px_190px] gap-3">
        <label>
          <span className="mb-1 block text-[14px] text-mut">နာမည်</span>
          <input value={it.name} onChange={(e) => patch({ name: e.target.value })} className={field} />
        </label>
        <label>
          <span className="mb-1 block text-[14px] text-mut">ဈေး (ကျပ်)</span>
          <input
            value={price}
            inputMode="numeric"
            onChange={(e) => {
              setSaved(false);
              setPrice(e.target.value.replace(/\D/g, ""));
            }}
            className={`${field} num`}
          />
        </label>
        <label>
          <span className="mb-1 block text-[14px] whitespace-nowrap text-mut">ပါဆယ်ခ (ကျပ်)</span>
          <input
            value={parcel}
            inputMode="numeric"
            placeholder="0"
            onChange={(e) => {
              setSaved(false);
              setParcel(e.target.value.replace(/\D/g, ""));
            }}
            className={`${field} num`}
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={it.categoryId}
          onChange={(e) => patch({ categoryId: Number(e.target.value) })}
          className="rounded border border-line2 bg-white px-3 py-1.5 leading-[1.9]"
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <Toggle on={it.popular} onClick={() => patch({ popular: !it.popular })} icon="star">
          လူကြိုက်များထဲ ပြမယ်
        </Toggle>
        <Toggle on={!it.active} onClick={() => patch({ active: !it.active })} icon="eyeOff">
          မီနူးကနေ ဖျောက်ထားမယ်
        </Toggle>
      </div>

      <div className="space-y-3">
        {it.groups.map((g, gi) => (
          <GroupCard key={g.id ?? `new${gi}`} g={g} onChange={(x) => setGroup(gi, x)} />
        ))}
        <button onClick={() => patch({ groups: [...it.groups, { name: "", multi: false, options: [{ name: "", price: 0, isDefault: true }] }] })} className={btn}>
          <Icon name="plus" size={16} />
          ရွေးစရာ အုပ်စု ထည့်မယ်
        </button>
      </div>

      <div className="sticky bottom-0 flex items-center gap-3 border-t border-line bg-canvas py-3">
        {err && <p className="rounded bg-alert px-3 py-1.5 font-semibold text-white">{err}</p>}
        {saved && !err && (
          <p className="flex items-center gap-1 font-semibold text-mut">
            <Icon name="check" size={16} />
            သိမ်းပြီးပြီ
          </p>
        )}
        <div className="flex-1" />
        <button disabled={busy} onClick={save} className={primary}>
          <Icon name="check" size={18} />
          သိမ်းမယ်
        </button>
      </div>
    </div>
  );
}

function Toggle({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon: "star" | "eyeOff"; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`flex items-center gap-1.5 rounded border px-3 py-1.5 font-semibold ${on ? "border-brand bg-brand-light" : "border-line2 bg-white text-mut"}`}>
      <Icon name={on ? "check" : icon} size={16} />
      {children}
    </button>
  );
}

function GroupCard({ g, onChange }: { g: EditGroup; onChange: (g: EditGroup | null) => void }) {
  const setOpt = (oi: number, p: Partial<EditGroup["options"][number]> | null) =>
    onChange({
      ...g,
      options: p ? g.options.map((o, i) => (i === oi ? { ...o, ...p } : o)) : g.options.filter((_, i) => i !== oi),
    });
  // in a pick-one group, ticking one default clears the others
  const setDefault = (oi: number) =>
    onChange({
      ...g,
      options: g.options.map((o, i) => (i === oi ? { ...o, isDefault: !o.isDefault } : g.multi ? o : { ...o, isDefault: false })),
    });

  return (
    <div className="rounded border border-line bg-white">
      <div className="flex items-center gap-2 border-b border-line p-2.5">
        <input value={g.name} onChange={(e) => onChange({ ...g, name: e.target.value })} placeholder="ဥပမာ အချိုအဆိမ့်" className={`${field} flex-1`} />
        <button onClick={() => onChange({ ...g, multi: !g.multi })} className={`${btn} whitespace-nowrap`}>
          <Icon name={g.multi ? "checks" : "check"} size={16} />
          {g.multi ? "ကြိုက်သလောက် ရွေးလို့ရ" : "တစ်ခုပဲ ရွေးရ"}
        </button>
        <button onClick={() => onChange(null)} className={`${btn} text-cancel`} aria-label="အုပ်စု ဖျက်မယ်">
          <Icon name="trash" size={16} />
        </button>
      </div>
      <div className="space-y-1.5 p-2.5">
        <div className="grid grid-cols-[1fr_120px_110px_44px] gap-2 text-[13px] text-mut">
          <span>ရွေးစရာ</span>
          <span>အပိုဈေး</span>
          <span>ပုံမှန်</span>
        </div>
        {g.options.map((o, oi) => (
          <div key={o.id ?? `new${oi}`} className="grid grid-cols-[1fr_120px_110px_44px] items-center gap-2">
            <input value={o.name} onChange={(e) => setOpt(oi, { name: e.target.value })} className={field} />
            <input
              value={o.price || ""}
              inputMode="numeric"
              placeholder="0"
              onChange={(e) => setOpt(oi, { price: Number(e.target.value.replace(/\D/g, "") || 0) })}
              className={`${field} num`}
            />
            <button onClick={() => setDefault(oi)} className={`${btn} ${o.isDefault ? "border-brand bg-brand-light text-ink" : "text-mut"}`}>
              {o.isDefault ? <Icon name="check" size={16} /> : null}
              ပုံမှန်
            </button>
            <button disabled={g.options.length === 1} onClick={() => setOpt(oi, null)} className="flex h-10 items-center justify-center text-mut disabled:opacity-25" aria-label="ဖယ်မယ်">
              <Icon name="x" size={18} />
            </button>
          </div>
        ))}
        <button onClick={() => onChange({ ...g, options: [...g.options, { name: "", price: 0, isDefault: false }] })} className={`${btn} mt-1`}>
          <Icon name="plus" size={16} />
          ရွေးစရာ ထည့်မယ်
        </button>
      </div>
    </div>
  );
}

function NotesTab({ data }: { data: AdminView }) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-2 gap-4 overflow-y-auto p-4">
      {(["food", "drink"] as const).map((st) => (
        <NoteList key={st} station={st} notes={data.notes.filter((n) => n.station === st)} />
      ))}
    </div>
  );
}

function NoteList({ station, notes }: { station: Station; notes: AdminView["notes"] }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);

  async function add() {
    if (!text.trim()) return;
    try {
      await send({ type: "addNote", station, text });
      setText("");
      setErr(null);
    } catch (e) {
      setErr(errorText(e));
    }
  }

  return (
    <section className="self-start rounded border border-line bg-white">
      <h2 className="border-b border-line px-4 py-2 font-bold">{stationName[station]}</h2>
      <p className="px-4 pt-2 text-[13px] text-mut">စားပွဲထိုးက အမယ်ရွေးရင် ဒီခလုတ်တွေ နှိပ်ရုံပဲ</p>
      <div className="flex flex-wrap gap-2 p-4">
        {notes.map((n) => (
          <span key={n.id} className="flex items-center gap-1 rounded border border-note bg-note-light py-0.5 pr-1 pl-3 font-semibold text-note">
            {n.text}
            <button onClick={() => send({ type: "deleteNote", id: n.id }).catch((e) => setErr(errorText(e)))} className="p-1" aria-label="ဖယ်မယ်">
              <Icon name="x" size={16} />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2 border-t border-line p-3">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="မှတ်ချက်အသစ်" className={field} />
        <button onClick={add} className={btn}>
          <Icon name="plus" size={16} />
          ထည့်မယ်
        </button>
      </div>
      {err && <p className="mx-3 mb-3 rounded bg-alert px-3 py-1.5 font-semibold text-white">{err}</p>}
    </section>
  );
}

function StaffTab({ data }: { data: AdminView }) {
  const [editing, setEditing] = useState<EditStaff | null>(null);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <div className="grid grid-cols-3 gap-2.5">
        {data.staff.map((s) => (
          <button
            key={s.id}
            onClick={() => setEditing({ id: s.id, name: s.name, role: s.role, active: s.active, canClose: s.canClose })}
            className={`flex items-center gap-3 rounded border border-line bg-white px-4 py-2.5 text-left ${s.active ? "" : "opacity-55"}`}
          >
            <Icon name="user" size={20} className="text-mut" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{s.name}</span>
              <span className="block text-[15px] text-mut">{s.active ? roleName[s.role] : "အလုပ်ထွက်သွားပြီ"}</span>
            </span>
            <span className="num rounded bg-canvas px-2 font-bold tracking-widest">{s.pin}</span>
            <Icon name="edit" size={16} className="text-mut" />
          </button>
        ))}
        <button onClick={() => setEditing({ name: "", role: "waiter", active: true, canClose: false })} className={`${btn} border-dashed py-2.5`}>
          <Icon name="plus" size={16} />
          ဝန်ထမ်းအသစ်
        </button>
      </div>
      {editing && <StaffSheet start={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function StaffSheet({ start, onClose }: { start: EditStaff; onClose: () => void }) {
  const [s, setS] = useState<EditStaff>(start);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    try {
      await send({ type: "staff", staff: { ...s, pin: pin || undefined } });
      onClose();
    } catch (e) {
      setErr(errorText(e));
    }
  }

  return (
    <Sheet title={start.id ? `${start.name} ကို ပြင်မယ်` : "ဝန်ထမ်းအသစ်"} onClose={onClose} width={620}>
      <div className="space-y-3">
        {err && <p className="rounded bg-alert px-3 py-2 font-semibold text-white">{err}</p>}
        <label className="block">
          <span className="mb-1 block text-[14px] text-mut">နာမည်</span>
          <input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} className={field} />
        </label>
        <div>
          <span className="mb-1 block text-[14px] text-mut">တာဝန်</span>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(roleName) as Role[]).map((r) => (
              <button
                key={r}
                onClick={() => setS({ ...s, role: r })}
                className={`rounded border px-3 py-1.5 font-semibold ${s.role === r ? "border-brand bg-brand-light" : "border-line2 bg-white"}`}
              >
                {roleName[r]}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="mb-1 block text-[14px] text-mut">{start.id ? "PIN အသစ် (မပြောင်းချင်ရင် အလွတ်ထားခဲ့)" : "PIN (ဂဏန်း 4 လုံး)"}</span>
          <input
            value={pin}
            inputMode="numeric"
            maxLength={4}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
            className={`${field} num w-40 tracking-[0.4em]`}
          />
        </label>
        {s.role !== "owner" && (
          <button
            onClick={() => setS({ ...s, canClose: !s.canClose })}
            className={`${btn} ${s.canClose ? "border-brand bg-brand-light" : "text-mut"}`}
          >
            <Icon name={s.canClose ? "check" : "x"} size={16} />
            စားပွဲပိတ်ခွင့် {s.canClose ? "ရှိတယ်" : "မရှိဘူး"}
          </button>
        )}
        {start.id && (
          <button onClick={() => setS({ ...s, active: !s.active })} className={btn}>
            <Icon name={s.active ? "ban" : "user"} size={16} />
            {s.active ? "ထွက်သွားပြီလို့ မှတ်မယ်" : "ပြန်ဝင်လာပြီ"}
          </button>
        )}
        {start.id && !s.active && <p className="text-[14px] font-semibold text-mut">သိမ်းလိုက်ရင် PIN နဲ့ ဝင်လို့ မရတော့ဘူး</p>}
        <div className="flex justify-end pt-2">
          <button onClick={save} className={primary}>
            <Icon name="check" size={18} />
            သိမ်းမယ်
          </button>
        </div>
      </div>
    </Sheet>
  );
}

function TablesTab({ data }: { data: AdminView }) {
  const [err, setErr] = useState<string | null>(null);
  const run = (type: "addTable" | "removeTable") =>
    send({ type })
      .then(() => setErr(null))
      .catch((e) => setErr(errorText(e)));

  return (
    <div className="p-6">
      <div className="max-w-md space-y-4 rounded border border-line bg-white p-5">
        <p className="text-xl font-bold">
          စားပွဲ <span className="num">{data.tables.length}</span> လုံး
        </p>
        <p className="text-[14px] text-mut">နံပါတ် 1 ကနေ အစဉ်လိုက်ပဲ။ ဖြုတ်ရင် နောက်ဆုံး တစ်လုံးကို ဖြုတ်မယ်။</p>
        {err && <p className="rounded bg-alert px-3 py-2 font-semibold text-white">{err}</p>}
        <div className="flex gap-2">
          <button onClick={() => run("removeTable")} className={btn}>
            <Icon name="minus" size={16} />
            တစ်လုံး ဖြုတ်မယ်
          </button>
          <button onClick={() => run("addTable")} className={btn}>
            <Icon name="plus" size={16} />
            တစ်လုံး ထည့်မယ်
          </button>
        </div>
      </div>
    </div>
  );
}
