"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Icon } from "@/components/icons";
import type { AdminView, EditGroup, EditItem } from "@/lib/admin";
import { GroupCard, type FieldErr } from "./group-card";
import { useGuard } from "./guard";
import { CopyGroupSheet, TakeGroupSheet } from "./pickers";
import { chime } from "@/lib/chime";
import { ActError } from "@/lib/live";
import { stationName } from "@/lib/my";
import { btn, digits, errorField, errorText, field, FieldError, focusField, onEnter, pick, primary, send, wrong } from "./shared";

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

// rows that were added and never filled in get dropped. ones saved before stay, emptying those is worth an error
const filled = (o: { id?: number; name: string; price: number }) => !!(o.id || o.name.trim() || o.price);
const tidy = (groups: EditGroup[]) =>
  groups
    .filter((g) => g.id || g.name.trim() || g.options.some(filled))
    .map((g) => ({ ...g, options: g.options.some(filled) ? g.options.filter(filled) : g.options.slice(0, 1) }));

export function ItemForm({
  start,
  startDirty,
  before,
  data,
  onSaved,
  onNext,
  onCopy,
  onDelete,
  onBack,
}: {
  start: EditItem;
  startDirty: boolean;
  before?: string;
  data: AdminView;
  onSaved: (it: EditItem) => void;
  onNext: (it: EditItem) => void;
  onCopy: (it: EditItem) => void;
  onDelete: (it: AdminView["items"][number]) => void;
  onBack: () => void;
}) {
  const guard = useGuard();
  const root = useRef<HTMLDivElement>(null);
  // the form keeps its own copy of the item, so a live refresh of the menu never touches what is being typed
  const [it, setIt] = useState<EditItem>(start);
  const [price, setPrice] = useState(start.id || start.price ? String(start.price) : "");
  const [parcel, setParcel] = useState(start.parcelExtra ? String(start.parcelExtra) : "");
  const [pieces, setPieces] = useState(start.pieces ? String(start.pieces) : "");
  const [dirty, setDirty] = useState(startDirty);
  const [err, setErr] = useState<FieldErr | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const saving = useRef(false);
  const [copyFrom, setCopyFrom] = useState<number | null>(null);
  const [taking, setTaking] = useState(false);

  const touch = () => {
    setDirty(true);
    guard.set(true);
  };
  // the boxes aren't disabled while it saves, that would drop the phone keyboard
  const patch = (p: Partial<EditItem>) => {
    if (saving.current) return;
    touch();
    setErr(null);
    setIt((cur) => ({ ...cur, ...p }));
  };
  const money = (set: (s: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    if (saving.current) return;
    touch();
    setErr(null);
    set(digits(e.target.value));
  };
  const setGroup = (gi: number, g: EditGroup | null) =>
    patch({ groups: g ? it.groups.map((x, i) => (i === gi ? g : x)) : it.groups.filter((_, i) => i !== gi) });
  function addGroup() {
    // nothing is the usual choice until they say so, or an extra egg ends up on every order
    flushSync(() => patch({ groups: [...it.groups, { name: "", multi: false, options: [{ name: "", price: 0, isDefault: false }] }] }));
    focusField(root.current, `group:${it.groups.length}`);
  }

  const own = data.categories.find((c) => c.id === it.categoryId)?.station;
  // looked up fresh, someone may order it while the form is open
  const stored = data.items.find((i) => i.id === it.id);
  const sameName = data.items.find((i) => i.id !== it.id && i.categoryId === it.categoryId && norm(i.name) === norm(it.name) && norm(it.name));

  function fail(e: unknown) {
    const f = errorField(e);
    flushSync(() => setErr({ field: f, text: errorText(e) }));
    if (f) focusField(root.current, f);
  }

  async function save(next: boolean) {
    if (saving.current) return;
    // the second half of a double tap lands on the fresh form
    if (!it.id && !dirty) return focusField(root.current, "name");
    setErr(null);
    if (!it.name.trim()) return fail(new ActError("no_name", { field: "name" }));
    if (price === "") return fail(new ActError("no_price", { field: "price" }));
    if (it.pieces && !pieces) return fail(new ActError("bad_pieces", { field: "pieces" }));
    const groups = tidy(it.groups);
    patch({ groups });
    saving.current = true;
    setBusy(true);
    try {
      const r = await send<{ item: EditItem }>({ type: "item", item: { ...it, groups, price: Number(price), parcelExtra: Number(parcel || 0), pieces: it.pieces ? Number(pieces) : 0 } });
      setIt(r.item);
      setDirty(false);
      setSaved(true);
      guard.set(false);
      // no toast, it would sit on the box that gets typed in or tapped next. the next form or the row says it
      chime("ok");
      if (next) onNext(r.item);
      else onSaved(r.item);
    } catch (e) {
      fail(e);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  // new ones come in a row, a fix is done once it's saved
  const enterSaves = (e: React.KeyboardEvent) => onEnter(e, () => save(!it.id));

  const label = "mb-1 block text-[14px] text-mut";
  const mark = (f: string) => (err?.field === f ? wrong : "");

  const status = dirty ? (
    <p className="flex items-center gap-1.5 font-semibold whitespace-nowrap text-mut">
      <Icon name="alert" size={16} />
      မသိမ်းရသေးဘူး
    </p>
  ) : it.id ? (
    <div className="flex items-center gap-3">
      <button onClick={() => onCopy(it)} className={btn}>
        <Icon name="layers" size={16} />
        ဒီအမယ်ကို ကူးမယ်
      </button>
      {saved && (
        <span className="flex items-center gap-1.5 font-semibold whitespace-nowrap">
          <Icon name="checkCircle" size={18} />
          သိမ်းပြီးပြီ
        </span>
      )}
    </div>
  ) : before ? (
    <p className="flex items-center gap-1.5 font-semibold">
      <Icon name="checkCircle" size={18} className="shrink-0" />
      <span className="min-w-0 truncate">{before}</span>
      <span className="shrink-0">သိမ်းပြီးပြီ</span>
    </p>
  ) : null;

  return (
    <div ref={root} className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-line bg-white py-1 pr-3 lg:hidden">
        <button onClick={onBack} className="flex min-h-12 shrink-0 items-center gap-1 px-3 font-semibold whitespace-nowrap text-mut">
          <Icon name="back" size={18} />
          အမယ်စာရင်း
        </button>
        <div className="min-w-0">{status}</div>
      </div>
      <div aria-busy={busy} className={`min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5 ${busy ? "opacity-50 transition-opacity delay-150" : ""}`}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_150px_190px]">
          <label className="col-span-2 sm:col-span-1" data-field="name">
            <span className={label}>နာမည်</span>
            <input
              autoFocus={!start.id}
              // a copy starts with the old name and typing should replace it, but not when you come back to fix a letter
              onFocus={(e) => startDirty && it.name === start.name && e.target.select()}
              value={it.name}
              enterKeyHint="next"
              onKeyDown={(e) => onEnter(e, () => focusField(root.current, "price"))}
              onChange={(e) => patch({ name: e.target.value })}
              className={`${field} ${mark("name")}`}
            />
            <FieldError text={err?.field === "name" ? err.text : null} />
            {sameName && !err && (
              <p className="mt-1 flex items-start gap-1.5 text-[14px] leading-[1.8] font-semibold text-mut">
                <Icon name="alert" size={16} className="mt-1.5 shrink-0" />
                ဒီအမျိုးအစားထဲမှာ ဒီနာမည် ရှိပြီးသား၊ ဆက်သိမ်းလို့ရတယ်
              </p>
            )}
          </label>
          <label data-field="price">
            <span className={label}>ဈေး (ကျပ်)</span>
            <input
              value={price}
              inputMode="numeric"
              enterKeyHint="done"
              onFocus={(e) => e.target.select()}
              onChange={money(setPrice)}
              onKeyDown={enterSaves}
              className={`${field} num ${mark("price")}`}
            />
            <FieldError text={err?.field === "price" ? err.text : null} />
          </label>
          <label data-field="parcel">
            <span className={`${label} whitespace-nowrap`}>ပါဆယ်ခ (ကျပ်)</span>
            <input
              value={parcel}
              inputMode="numeric"
              placeholder="0"
              enterKeyHint="done"
              onFocus={(e) => e.target.select()}
              onChange={money(setParcel)}
              onKeyDown={enterSaves}
              className={`${field} num ${mark("parcel")}`}
            />
            <FieldError text={err?.field === "parcel" ? err.text : null} />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={it.categoryId}
            onChange={(e) => patch({ categoryId: Number(e.target.value) })}
            className="min-h-12 w-full rounded border border-line2 bg-white px-3 py-1.5 leading-[1.9] sm:w-auto"
            aria-label="အမျိုးအစား"
          >
            {data.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button onClick={() => patch({ popular: !it.popular })} className={`${btn} ${it.popular ? pick(true) : "text-mut"}`}>
            <Icon name={it.popular ? "check" : "star"} size={16} />
            လူကြိုက်များ
          </button>
          <button onClick={() => patch({ active: !it.active })} className={`${btn} ${it.active ? "text-mut" : pick(true)}`}>
            <Icon name={it.active ? "eyeOff" : "check"} size={16} />
            {it.active ? "ဖျောက်ထားမယ်" : "ဖျောက်ထားတယ်"}
          </button>
        </div>

        <div>
          <p className={label}>ဘယ်ကို ပို့မလဲ</p>
          <div className="flex flex-wrap gap-2">
            {(["food", "drink", "self"] as const).map((s) => (
              // same as the category is saved as nothing, so it still follows when the category is switched
              <button key={s} onClick={() => patch({ station: s === own ? null : s })} className={`${btn} ${pick((it.station ?? own) === s)}`}>
                {stationName[s]}
              </button>
            ))}
          </div>
          {own && (
            <p className="mt-1 text-[14px] leading-[1.8] text-mut">
              {own === "self" ? "ဒီအမျိုးအစားကို ပုံမှန် စားပွဲထိုးက ကိုယ်တိုင် ယူတယ်" : `ဒီအမျိုးအစားက ပုံမှန် ${stationName[own]}ကို သွားတယ်`}
            </p>
          )}
        </div>

        <div data-field="pieces">
          <button
            onClick={() => {
              patch({ pieces: it.pieces ? 0 : 4 });
              if (!it.pieces && !pieces) setPieces("4");
            }}
            className={`${btn} ${it.pieces ? pick(true) : "text-mut"}`}
          >
            <Icon name={it.pieces ? "check" : "minus"} size={16} />
            သုံးသလောက် ရှင်း
          </button>
          {it.pieces > 0 && (
            <label className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-[14px] leading-[1.8] text-mut">1 ပွဲမှာ ဘယ်နှစ်ခု ပါလဲ</span>
              <input
                value={pieces}
                inputMode="numeric"
                enterKeyHint="done"
                onFocus={(e) => e.target.select()}
                onChange={money(setPieces)}
                onKeyDown={enterSaves}
                className={`${field} num !w-20 ${mark("pieces")}`}
              />
            </label>
          )}
          <FieldError text={err?.field === "pieces" ? err.text : null} />
          {it.pieces > 0 && <p className="mt-1 text-[14px] leading-[1.8] text-mut">ငွေမရှင်းခင် ရေပါ။ သုံးသလောက်ပဲ ငွေယူမယ်။</p>}
        </div>

        <div className="space-y-3">
          {it.groups.map((g, gi) => (
            <GroupCard key={g.id ?? `new${gi}`} g={g} gi={gi} err={err} onChange={(x) => setGroup(gi, x)} onCopyTo={() => setCopyFrom(gi)} />
          ))}
          <div className="flex flex-wrap gap-2">
            <button onClick={addGroup} className={btn}>
              <Icon name="plus" size={16} />
              ရွေးစရာ အုပ်စု ထည့်မယ်
            </button>
            <button onClick={() => setTaking(true)} className={btn}>
              <Icon name="layers" size={16} />
              တခြားအမယ်က ယူမယ်
            </button>
          </div>
        </div>

        {stored && (
          <div className="border-t border-line2 pt-4">
            {stored.ordered ? (
              <p className="text-[14px] leading-[1.8] text-mut">အော်ဒါမှာ ပါဖူးလို့ ဖျက်လို့ မရဘူး၊ ဖျောက်ထားလို့ပဲ ရတယ်</p>
            ) : (
              <button disabled={busy} onClick={() => onDelete(stored)} className={`${btn} !border-ink`}>
                <Icon name="trash" size={16} />
                ဒီအမယ်ကို ဖျက်မယ်
              </button>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-line bg-canvas px-4 py-3 sm:px-5">
        {err && !err.field && <p className="mb-2 rounded bg-alert px-3 py-1.5 font-semibold text-white">{err.text}</p>}
        <div className="flex items-center gap-2">
          <div className="hidden min-w-0 flex-1 lg:block">{status}</div>
          {/* preventDefault keeps the cursor in its box, so the phone keyboard doesn't drop between two items */}
          <button disabled={busy} onMouseDown={(e) => e.preventDefault()} onClick={() => save(true)} className={`${btn} flex-1 lg:flex-none`}>
            <Icon name="plus" size={16} />
            သိမ်းပြီး နောက်တစ်ခု
          </button>
          <button disabled={busy} onClick={() => save(false)} className={`${primary} flex-1 lg:flex-none`}>
            <Icon name="check" size={18} />
            သိမ်းမယ်
          </button>
        </div>
      </div>

      {copyFrom !== null && (
        <CopyGroupSheet group={it.groups[copyFrom]} items={data.items} categories={data.categories} selfId={it.id} onClose={() => setCopyFrom(null)} />
      )}
      {taking && (
        <TakeGroupSheet
          items={data.items}
          categories={data.categories}
          selfId={it.id}
          onTake={(g) => patch({ groups: [...it.groups, g] })}
          onClose={() => setTaking(false)}
        />
      )}
    </div>
  );
}
