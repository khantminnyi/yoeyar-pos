"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { useFeedback } from "@/components/toast";
import { stationName } from "@/lib/my";
import type { AdminView } from "@/lib/admin";
import type { Station } from "@/lib/shop";
import { btn, errorText, field, FieldError, onEnter, send } from "./shared";

export function NotesTab({ data }: { data: AdminView }) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 content-start gap-4 overflow-y-auto p-4 md:grid-cols-2">
      {(["food", "drink"] as const).map((st) => (
        <NoteList key={st} station={st} notes={data.notes.filter((n) => n.station === st)} />
      ))}
    </div>
  );
}

function NoteList({ station, notes }: { station: Station; notes: AdminView["notes"] }) {
  const { toast } = useFeedback();
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add(t: string) {
    if (!t.trim() || busy) return;
    setBusy(true);
    try {
      await send({ type: "addNote", station, text: t });
      // leave it alone if they are already typing the next one
      setText((cur) => (cur === t ? "" : cur));
      setErr(null);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(n: { id: number; text: string }) {
    try {
      await send({ type: "deleteNote", id: n.id });
      toast(`"${n.text}" ဖယ်ပြီးပြီ`, { kind: "info", action: { label: "ပြန်ထည့်", run: () => void add(n.text) } });
    } catch (e) {
      setErr(errorText(e));
    }
  }

  return (
    <section className="self-start rounded border border-line bg-white">
      <h2 className="border-b border-line px-4 py-2 font-bold">{stationName[station]}</h2>
      <p className="px-4 pt-2 text-[14px] leading-[1.8] text-mut">စားပွဲထိုး အမယ်ရွေးရင် ဒီခလုတ်တွေ ပေါ်မယ်၊ နှိပ်ရုံပဲ</p>
      <div className="flex flex-wrap gap-2 p-4">
        {notes.map((n) => (
          <span key={n.id} className="flex items-center gap-1 rounded border border-note bg-note-light py-0.5 pr-1 pl-3 font-semibold text-note">
            {n.text}
            <button onClick={() => remove(n)} className="flex h-12 w-12 items-center justify-center" aria-label="ဖယ်မယ်">
              <Icon name="x" size={16} />
            </button>
          </span>
        ))}
      </div>
      <div className="border-t border-line p-3">
        <div className="flex gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => onEnter(e, () => add(text))}
            placeholder="မှတ်ချက်အသစ်"
            className={field}
          />
          <button onClick={() => add(text)} disabled={busy} className={btn}>
            <Icon name="plus" size={16} />
            ထည့်မယ်
          </button>
        </div>
        <FieldError text={err} />
      </div>
    </section>
  );
}
