"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { useFeedback } from "@/components/toast";
import type { AdminView, EditGroup } from "@/lib/admin";
import { useBack } from "./guard";
import { Banner, btn, errorText, field, pick, primary, send } from "./shared";

type Items = AdminView["items"];

function Search({ q, setQ }: { q: string; setQ: (s: string) => void }) {
  return <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="နာမည်နဲ့ ရှာမယ်" className={field} />;
}

const matches = (items: Items, q: string) => {
  const n = q.trim().toLowerCase();
  return n ? items.filter((i) => i.name.toLowerCase().includes(n)) : items;
};

// puts the group on every ticked item. the ones that already have a group of that name are skipped
export function CopyGroupSheet({ group, items, categories, selfId, onClose }: { group: EditGroup; items: Items; categories: AdminView["categories"]; selfId?: number; onClose: () => void }) {
  const { toast } = useFeedback();
  const [q, setQ] = useState("");
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useBack(true, onClose);
  const list = matches(items.filter((i) => i.id !== selfId && i.active), q);
  const catName = (id: number) => categories.find((c) => c.id === id)?.name ?? "";

  const flip = (id: number) =>
    setTicked((t) => {
      const n = new Set(t);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  async function go() {
    setBusy(true);
    try {
      const r = await send<{ added: number; skipped: number }>({
        type: "addGroup",
        group: { ...group, id: undefined, options: group.options.map((o) => ({ ...o, id: undefined })) },
        itemIds: [...ticked],
      });
      toast(r.skipped ? `${r.added} ခုမှာ ထည့်ပြီးပြီ၊ ${r.skipped} ခုမှာ ရှိပြီးသား` : `${r.added} ခုမှာ ထည့်ပြီးပြီ`);
      onClose();
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Sheet title={`"${group.name || "အုပ်စု"}" ကို ကူးမယ်`} onClose={onClose} width={640}>
      <div className="space-y-3">
        <Banner text={err} />
        <Search q={q} setQ={setQ} />
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => setTicked((t) => new Set([...t, ...list.map((i) => i.id)]))} className={btn}>
            <Icon name="checks" size={16} />
            ရှာတွေ့တာ အကုန်ရွေးမယ်
          </button>
          <button disabled={!ticked.size} onClick={() => setTicked(new Set())} className={btn}>
            ရွေးတာ ဖြုတ်မယ်
          </button>
          <span className="text-[14px] text-mut">
            ရွေးထား <span className="num font-bold">{ticked.size}</span> ခု
          </span>
        </div>
        <div className="max-h-[45vh] divide-y divide-line overflow-y-auto rounded border border-line">
          {list.map((i) => (
            <button key={i.id} onClick={() => flip(i.id)} className="flex min-h-12 w-full items-center gap-3 px-3 py-1.5 text-left">
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border ${pick(ticked.has(i.id))}`}>
                {ticked.has(i.id) && <Icon name="check" size={14} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{i.name}</span>
                <span className="block text-[13px] text-mut">{catName(i.categoryId)}</span>
              </span>
            </button>
          ))}
          {list.length === 0 && <p className="py-6 text-center text-mut">မတွေ့ဘူး</p>}
        </div>
        <div className="flex justify-end">
          <button disabled={busy || !ticked.size} onClick={go} className={primary}>
            <Icon name="check" size={18} />
            ထည့်မယ်
          </button>
        </div>
      </div>
    </Sheet>
  );
}

// takes a group from another item into the form, without ids, so it is a copy
export function TakeGroupSheet({ items, categories, selfId, onTake, onClose }: { items: Items; categories: AdminView["categories"]; selfId?: number; onTake: (g: EditGroup) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  useBack(true, onClose);
  const list = matches(items.filter((i) => i.id !== selfId && i.groups.length > 0), q);
  const catName = (id: number) => categories.find((c) => c.id === id)?.name ?? "";

  return (
    <Sheet title="တခြားအမယ်က ရွေးစရာ ယူမယ်" onClose={onClose} width={640}>
      <div className="space-y-3">
        <Search q={q} setQ={setQ} />
        <div className="max-h-[55vh] divide-y divide-line overflow-y-auto rounded border border-line">
          {list.map((i) => (
            <div key={i.id}>
              <button onClick={() => setOpen(open === i.id ? null : i.id)} className="flex min-h-12 w-full items-center gap-3 px-3 py-1.5 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{i.name}</span>
                  <span className="block text-[13px] text-mut">{catName(i.categoryId)}</span>
                </span>
                <Icon name={open === i.id ? "up" : "down"} size={16} className="text-mut" />
              </button>
              {open === i.id && (
                <div className="space-y-1.5 bg-canvas p-2">
                  {i.groups.map((g) => (
                    <button
                      key={g.id}
                      onClick={() => {
                        onTake({ name: g.name, multi: g.multi, options: g.options.map((o) => ({ name: o.name, price: o.price, isDefault: o.isDefault })) });
                        onClose();
                      }}
                      className={`${btn} w-full flex-col items-start !whitespace-normal bg-white text-left`}
                    >
                      <span className="font-bold">{g.name}</span>
                      <span className="text-[14px] font-normal text-mut">{g.options.map((o) => o.name).join("၊ ")}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          {list.length === 0 && <p className="py-6 text-center text-mut">မတွေ့ဘူး</p>}
        </div>
      </div>
    </Sheet>
  );
}
