"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { useFeedback } from "@/components/toast";
import { chime } from "@/lib/chime";
import { kyat, stationName } from "@/lib/my";
import type { AdminView, EditItem } from "@/lib/admin";
import type { Goes } from "@/lib/shop";
import { useBack, useDiscard, useGuard } from "./guard";
import { BulkSheet } from "./bulk-sheet";
import { ItemForm } from "./item-form";
import { btn, digits, errorText, field, FieldError, onEnter, pick, primary, send, wrong } from "./shared";

type Item = AdminView["items"][number];
type Step = "cats" | "items" | "form";
type CatDraft = { id?: number; name: string; station: Goes };

const blank = (categoryId: number): EditItem => ({ categoryId, name: "", price: 0, parcelExtra: 0, popular: false, active: true, station: null, pieces: 0, groups: [] });
const isWide = () => window.matchMedia("(min-width: 1024px)").matches;

export function MenuTab({ data }: { data: AdminView }) {
  const { toast, confirm } = useFeedback();
  const guard = useGuard();
  const keys = useRef(0);
  const [catId, setCatId] = useState<number | null>(data.categories[0]?.id ?? null);
  const [form, setForm] = useState<{ key: number; start: EditItem; dirty: boolean; before?: string } | null>(null);
  const [openId, setOpenId] = useState<number | undefined>();
  const [step, setStep] = useState<Step>("cats");
  const [q, setQ] = useState("");
  const [hiddenOnly, setHiddenOnly] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [catSheet, setCatSheet] = useState<CatDraft | null>(null);
  // prices from before this sitting, shown struck out next to the new one
  const [was, setWas] = useState<Record<number, number>>({});

  // the item just saved or closed, the list scrolls to it
  const [cameFrom, setCameFrom] = useState<{ id?: number; saved: boolean } | null>(null);

  // one that was just added isn't in data for a moment. falling back to the first would put the next item in the wrong place
  const cat = data.categories.find((c) => c.id === (catId ?? data.categories[0]?.id));
  const needle = q.trim().toLowerCase();
  const wide = !!needle || hiddenOnly;
  const scope = data.items.filter((i) => (wide || i.categoryId === cat?.id) && (!needle || i.name.toLowerCase().includes(needle)));
  const shownLive = hiddenOnly ? [] : scope.filter((i) => i.active);
  const shownHidden = scope.filter((i) => !i.active);
  const hiddenCount = data.items.filter((i) => !i.active).length;
  const catName = (id: number) => data.categories.find((c) => c.id === id)?.name ?? "";
  // phones show one step at a time, wide screens show all three
  const mobile: Step = step === "form" && form ? "form" : wide || step === "items" ? "items" : "cats";

  async function openForm(start: EditItem, dirty = false) {
    if (!(await guard.leave())) return;
    setForm({ key: ++keys.current, start, dirty });
    setCameFrom(null);
    setOpenId(start.id);
    setStep("form");
    if (dirty) guard.set(true);
  }

  // a new one only lands in data a moment after the save
  const landed = data.items.some((i) => i.id === cameFrom?.id);
  useEffect(() => {
    if (landed) document.querySelector(`[data-item="${cameFrom?.id}"]`)?.scrollIntoView({ block: "center" });
  }, [cameFrom, landed, mobile]);

  function showList(id?: number, saved = false) {
    setForm(null);
    setOpenId(undefined);
    setStep("items");
    setCameFrom({ id, saved });
  }

  async function closeForm() {
    if (await guard.leave()) showList(openId ?? cameFrom?.id);
  }

  function openCat(id: number) {
    setCatId(id);
    setQ("");
    setHiddenOnly(false);
    setStep("items");
    // an empty new form follows along, or the next item lands in the category before this one
    if (form && !form.start.id && !openId && !guard.dirty()) setForm({ key: ++keys.current, start: blank(id), dirty: false });
  }

  function toCats() {
    setQ("");
    setHiddenOnly(false);
    setStep("cats");
  }

  useBack(!!form || mobile !== "cats", () => {
    if (form) return closeForm();
    if (isWide()) return false;
    toCats();
  });

  function copyOf(it: EditItem): EditItem {
    return { ...it, id: undefined, groups: it.groups.map((g) => ({ ...g, id: undefined, options: g.options.map((o) => ({ ...o, id: undefined })) })) };
  }

  function dropForm() {
    guard.set(false);
    setForm(null);
    setOpenId(undefined);
  }

  async function deleteItem(it: Item) {
    if (!(await confirm({ title: `${it.name} ကို ဖျက်မလား`, body: "ဖျက်ပြီးရင် ပြန်ယူလို့ မရဘူး", ok: "ဖျက်မယ်", danger: true, icon: "trash" }))) return;
    try {
      await send({ type: "deleteItem", id: it.id });
      dropForm();
      setStep("items");
      toast("ဖျက်ပြီးပြီ");
    } catch (e) {
      toast(errorText(e), { kind: "alert" });
    }
  }

  async function clearMenu() {
    const ok = await confirm({
      title: "မီနူးတစ်ခုလုံး ဖျက်ပြီး အလွတ်က စမလား",
      body: `အမျိုးအစား ${data.categories.length} ခုနဲ့ အမယ် ${data.items.length} ခု ပျက်သွားမယ်။ ဝန်ထမ်း၊ စားပွဲ၊ မှတ်ချက်ခလုတ်၊ ငွေပေးနည်းတွေ ဒီအတိုင်း ကျန်မယ်။ မဖျက်ခင် အရန်ဖိုင် အရင်သိမ်းပေးမယ်။`,
      ok: "အကုန်ဖျက်မယ်",
      danger: true,
      icon: "trash",
    });
    if (!ok) return;
    try {
      await send({ type: "clearMenu" });
      dropForm();
      setCatId(null);
      toCats();
      toast("ဖျက်ပြီးပြီ");
    } catch (e) {
      toast(errorText(e), { kind: "alert" });
    }
  }

  async function unhide(it: Item) {
    try {
      await send({ type: "patchItem", id: it.id, active: true });
      chime("ok");
      setCameFrom({ id: it.id, saved: true });
    } catch (e) {
      toast(errorText(e), { kind: "alert" });
    }
  }

  // no toast on these, with twenty prices in a row they pile up over the search box and the first rows
  async function setPrice(it: Item, price: number) {
    try {
      await send({ type: "patchItem", id: it.id, price });
      chime("ok");
      setWas((w) => ({ ...w, [it.id]: w[it.id] ?? it.price }));
      return true;
    } catch (e) {
      toast(errorText(e), { kind: "alert" });
      return false;
    }
  }

  async function move(type: "moveItem" | "moveCategory", id: number, dir: -1 | 1) {
    try {
      await send({ type, id, dir });
    } catch (e) {
      toast(errorText(e), { kind: "alert" });
    }
  }

  function row(it: Item, i: number, list: Item[], canMove: boolean) {
    const open = openId === it.id;
    return (
      <div key={it.id} data-item={it.id} className={`mb-1.5 flex items-stretch rounded border bg-white ${open ? "border-ink" : "border-line"}`}>
        <button onClick={() => openForm(it)} className="min-h-12 min-w-0 flex-1 px-3 py-1.5 text-left">
          <span className={`flex items-center gap-1.5 font-semibold ${it.active ? "" : "text-mut"}`}>
            {it.popular && <Icon name="star" size={14} className="shrink-0 text-mut" />}
            {it.name}
          </span>
          {(wide || !it.active) && <span className="block text-[13px] text-mut">{catName(it.categoryId)}</span>}
          {it.station && <span className="block text-[13px] text-mut">{stationName[it.station]}</span>}
          {was[it.id] !== undefined && was[it.id] !== it.price && <s className="num block text-[14px] text-mut">{kyat(was[it.id])}</s>}
          {cameFrom?.saved && cameFrom.id === it.id && (
            <span className="flex items-center gap-1 text-[14px] text-mut lg:hidden">
              <Icon name="checkCircle" size={15} />
              သိမ်းပြီးပြီ
            </span>
          )}
        </button>
        {open ? (
          <span className="num flex items-center px-3 text-[15px] text-mut">{kyat(it.price)}</span>
        ) : (
          <PriceBox key={`${it.id}-${it.price}`} it={it} onCommit={(n) => setPrice(it, n)} />
        )}
        {it.active ? (
          canMove && (
            <div className="flex">
              <button disabled={i === 0} onClick={() => move("moveItem", it.id, -1)} className="flex w-12 items-center justify-center disabled:opacity-25" aria-label="အပေါ်ရွှေ့">
                <Icon name="up" size={16} />
              </button>
              <button
                disabled={i === list.length - 1}
                onClick={() => move("moveItem", it.id, 1)}
                className="flex w-12 items-center justify-center disabled:opacity-25"
                aria-label="အောက်ရွှေ့"
              >
                <Icon name="down" size={16} />
              </button>
            </div>
          )
        ) : open ? null : (
          <button
            onClick={() => unhide(it)}
            className="flex min-h-12 items-center gap-1.5 border-l border-line px-3 font-semibold whitespace-nowrap"
          >
            <Icon name="eyeOff" size={16} />
            ပြန်ပြမယ်
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={`gap-2 border-b border-line bg-white p-2 ${mobile === "form" ? "hidden lg:flex" : "flex"}`}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="အမယ်နာမည်နဲ့ ရှာမယ်" aria-label="ရှာမယ်" className={field} />
        <button onClick={() => setHiddenOnly(!hiddenOnly)} className={`${btn} shrink-0 ${hiddenOnly ? pick(true) : "text-mut"}`}>
          <Icon name="eyeOff" size={16} />
          ဖျောက်ထားတာ <span className="num">{hiddenCount}</span>
        </button>
        <button onClick={async () => (await guard.leave()) && (dropForm(), setBulk(true))} className={`${btn} shrink-0`}>
          <Icon name="checks" size={16} />
          အများကြီး ပြင်မယ်
        </button>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-1 lg:grid-cols-[230px_380px_minmax(0,1fr)]">
        <section className={`min-h-0 flex-col border-r border-line bg-white ${mobile === "cats" ? "flex" : "hidden"} lg:flex`}>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {data.categories.map((c, i) => {
              const on = c.id === cat?.id && !wide;
              return (
                <div key={c.id} className="border-b border-line">
                  <button
                    onClick={() => openCat(c.id)}
                    className={`flex min-h-12 w-full items-center justify-between gap-2 px-4 py-2 text-left ${on ? "bg-ink text-white" : ""}`}
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold">{c.name}</span>
                      <span className={`block text-[13px] ${on ? "text-white/75" : "text-mut"}`}>{stationName[c.station]}</span>
                    </span>
                    <span className={`num text-[14px] ${on ? "text-white/75" : "text-mut"}`}>{data.items.filter((x) => x.categoryId === c.id && x.active).length}</span>
                  </button>
                  {on && (
                    <div className="flex gap-1.5 bg-canvas p-1.5">
                      <button disabled={i === 0} onClick={() => move("moveCategory", c.id, -1)} className={`${btn} w-12 shrink-0 px-0`} aria-label="အပေါ်ရွှေ့">
                        <Icon name="up" size={16} />
                      </button>
                      <button
                        disabled={i === data.categories.length - 1}
                        onClick={() => move("moveCategory", c.id, 1)}
                        className={`${btn} w-12 shrink-0 px-0`}
                        aria-label="အောက်ရွှေ့"
                      >
                        <Icon name="down" size={16} />
                      </button>
                      <button onClick={() => setCatSheet(c)} className={`${btn} flex-1`}>
                        <Icon name="edit" size={16} />
                        ပြင်မယ်
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {data.categories.length === 0 && <p className="px-4 py-8 text-center text-mut">မီနူး အလွတ်ပဲ။ အမျိုးအစား အရင်ထည့်ပါ</p>}
          </div>
          <button onClick={() => setCatSheet({ name: "", station: "food" })} className={`${btn} m-3`}>
            <Icon name="plus" size={16} />
            အမျိုးအစားအသစ်
          </button>
          {!data.anyOrders && data.categories.length > 0 && (
            <div className="border-t border-line p-3">
              <button onClick={clearMenu} className={`${btn} w-full !border-ink`}>
                <Icon name="trash" size={16} />
                မီနူး အလွတ်က စမယ်
              </button>
            </div>
          )}
        </section>

        <section className={`min-h-0 flex-col border-r border-line ${mobile === "items" ? "flex" : "hidden"} lg:flex`}>
          <div className="flex items-center gap-2 border-b border-line bg-white px-2">
            <button
              onClick={toCats}
              className="flex min-h-12 items-center gap-1 pr-2 font-semibold whitespace-nowrap text-mut lg:hidden"
            >
              <Icon name="back" size={18} />
              အမျိုးအစားတွေ
            </button>
            <p className="min-w-0 flex-1 truncate py-2 text-right font-bold lg:text-left">
              {needle ? `"${q.trim()}"` : hiddenOnly ? "ဖျောက်ထားတာတွေ" : cat?.name}
            </p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {shownLive.map((it, i) => row(it, i, shownLive, !wide))}
            {!hiddenOnly && shownLive.length === 0 && shownHidden.length === 0 && (
              <p className="py-6 text-center text-mut">{needle ? "မတွေ့ဘူး" : "အမယ် မရှိသေးဘူး"}</p>
            )}
            {shownHidden.length > 0 && (
              <>
                {!hiddenOnly && (
                  <p className="mt-3 mb-1.5 flex items-center gap-1.5 border-t border-line px-1 pt-3 text-[14px] font-semibold text-mut">
                    <Icon name="eyeOff" size={14} />
                    ဖျောက်ထားတာ <span className="num">{shownHidden.length}</span> ခု
                  </p>
                )}
                {shownHidden.map((it, i) => row(it, i, shownHidden, false))}
              </>
            )}
            {hiddenOnly && shownHidden.length === 0 && <p className="py-6 text-center text-mut">ဖျောက်ထားတာ မရှိဘူး</p>}
          </div>
          {cat && (
            <button onClick={() => openForm(blank(cat.id))} className={`${btn} m-3`}>
              <Icon name="plus" size={16} />
              အမယ်အသစ်
            </button>
          )}
        </section>

        <section className={`min-h-0 ${mobile === "form" ? "block" : "hidden"} lg:block`}>
          {form ? (
            <ItemForm
              key={form.key}
              start={form.start}
              startDirty={form.dirty}
              before={form.before}
              data={data}
              onSaved={(it) => {
                setCatId(it.categoryId);
                if (isWide()) setOpenId(it.id);
                else showList(it.id, true);
              }}
              onNext={(it) => {
                setCatId(it.categoryId);
                setForm({ key: ++keys.current, start: blank(it.categoryId), dirty: false, before: it.name });
                setOpenId(undefined);
                setCameFrom({ id: it.id, saved: true });
              }}
              onCopy={(it) => openForm(copyOf(it), true)}
              onDelete={deleteItem}
              onBack={closeForm}
            />
          ) : (
            <p className="py-16 text-center text-mut">ဘယ်ဘက်က အမယ်တစ်ခု နှိပ်ပြီး ပြင်ပါ</p>
          )}
        </section>
      </div>

      {bulk && <BulkSheet data={data} startCat={wide ? null : (cat?.id ?? null)} onClose={() => setBulk(false)} />}

      {catSheet && (
        <CategorySheet
          start={catSheet}
          inside={data.items.filter((i) => i.categoryId === catSheet.id)}
          onClose={() => setCatSheet(null)}
          onDeleted={() => {
            if (form?.start.categoryId === catSheet.id) dropForm();
            setCatSheet(null);
            setCatId(data.categories.find((c) => c.id !== catSheet.id)?.id ?? null);
            setStep("cats");
          }}
          onSaved={(id) => {
            if (!catSheet.id) openCat(id);
            setCatSheet(null);
          }}
        />
      )}
    </div>
  );
}

// next on the keyboard goes to the price below, for going down the list with a paper menu
function nextPrice(from: HTMLInputElement) {
  const all = [...document.querySelectorAll<HTMLInputElement>("[data-price]")];
  const to = all[all.indexOf(from) + 1];
  if (!to) return from.blur();
  to.scrollIntoView({ block: "nearest" });
  to.focus();
}

// uncontrolled on purpose: a live refresh with the same price leaves the key alone and the typing with it
function PriceBox({ it, onCommit }: { it: Item; onCommit: (n: number) => Promise<boolean> }) {
  return (
    <input
      defaultValue={it.price}
      inputMode="numeric"
      aria-label={`${it.name} ဈေး`}
      data-price
      enterKeyHint="next"
      onFocus={(e) => e.target.select()}
      onInput={(e) => (e.currentTarget.value = digits(e.currentTarget.value))}
      onKeyDown={(e) => onEnter(e, () => nextPrice(e.currentTarget))}
      onBlur={async (e) => {
        const box = e.currentTarget;
        const n = Number(box.value);
        if (box.value === "" || n === it.price) box.value = String(it.price);
        else if (!(await onCommit(n))) box.value = String(it.price);
      }}
      className="num my-0.5 min-h-12 w-24 rounded border border-transparent bg-canvas px-2 text-right focus:border-brand focus:bg-white focus:outline-none"
    />
  );
}

function CategorySheet({ start, inside, onClose, onSaved, onDeleted }: { start: CatDraft; inside: Item[]; onClose: () => void; onSaved: (id: number) => void; onDeleted: () => void }) {
  const { toast, confirm } = useFeedback();
  const discard = useDiscard();
  const [name, setName] = useState(start.name);
  const [station, setStation] = useState(start.station);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = name !== start.name || station !== start.station;
  const ordered = inside.filter((i) => i.ordered).length;
  const hidden = inside.filter((i) => !i.active).length;

  async function close() {
    if (changed && !(await discard())) return;
    onClose();
  }
  useBack(true, close);

  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      const r = await send({ type: "category", id: start.id, name, station });
      toast("သိမ်းပြီးပြီ");
      onSaved(r.id as number);
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
    }
  }

  async function remove() {
    const body = inside.length
      ? `အထဲက အမယ် ${inside.length} ခုပါ ပျက်သွားမယ်${hidden ? `၊ ဖျောက်ထားတာ ${hidden} ခုလည်း ပါတယ်` : ""}။ ပြန်ယူလို့ မရဘူး။`
      : "အထဲမှာ အမယ် မရှိဘူး";
    if (!(await confirm({ title: `${start.name} ကို ဖျက်မလား`, body, ok: "ဖျက်မယ်", danger: true, icon: "trash" }))) return;
    if (busy) return;
    setBusy(true);
    try {
      await send({ type: "deleteCategory", id: start.id });
      toast("ဖျက်ပြီးပြီ");
      onDeleted();
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Sheet title={start.id ? "အမျိုးအစား ပြင်မယ်" : "အမျိုးအစားအသစ်"} onClose={close}>
      <div className="space-y-3">
        <div>
          <input
            autoFocus
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setErr(null);
            }}
            onKeyDown={(e) => onEnter(e, save)}
            placeholder="ဥပမာ ခေါက်ဆွဲ"
            className={`${field} ${err ? wrong : ""}`}
          />
          <FieldError text={err} />
        </div>
        <div>
          <p className="mb-1 text-[14px] text-mut">ဘယ်ကို ပို့မလဲ</p>
          <div className="flex flex-wrap gap-2">
            {(["food", "drink", "self"] as const).map((s) => (
              <button key={s} onClick={() => setStation(s)} className={`${btn} ${pick(station === s)}`}>
                {stationName[s]}
              </button>
            ))}
          </div>
        </div>
        {start.id && ordered > 0 && (
          <p className="text-[14px] leading-[1.8] text-mut">
            အထဲက <span className="num">{ordered}</span> ခုက အော်ဒါမှာ ပါဖူးလို့ ဖျက်လို့ မရဘူး
          </p>
        )}
        <div className="flex flex-wrap gap-2 pt-2">
          {start.id && ordered === 0 && (
            <button disabled={busy} onClick={remove} className={`${btn} !border-ink`}>
              <Icon name="trash" size={16} />
              ဖျက်မယ်
            </button>
          )}
          <div className="flex-1" />
          <button disabled={busy} onClick={save} className={primary}>
            <Icon name="check" size={18} />
            သိမ်းမယ်
          </button>
        </div>
      </div>
    </Sheet>
  );
}
