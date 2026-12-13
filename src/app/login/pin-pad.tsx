"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { roleName } from "@/lib/my";

export function PinPad({ staff }: { staff: { id: number; name: string; role: string }[] }) {
  const router = useRouter();
  const [who, setWho] = useState<{ id: number; name: string; role: string } | null>(null);
  const [pin, setPin] = useState("");
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);

  async function press(k: string) {
    if (busy || !who) return;
    setWrong(false);
    const next = (pin + k).slice(0, 4);
    setPin(next);
    if (next.length < 4) return;
    setBusy(true);
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ staffId: who.id, pin: next }),
    }).catch(() => null);
    if (res?.ok) {
      router.replace((await res.json()).go);
      return;
    }
    setBusy(false);
    setPin("");
    setWrong(true);
  }

  return (
    <main className="grid h-full grid-cols-[1fr_440px] bg-white">
      <section className="overflow-auto border-r border-line bg-canvas p-8">
        <h1 className="text-3xl leading-[1.7] font-bold text-brand-dark">ရိုးရာ</h1>
        <p className="mb-5 text-lg text-mut">ကိုယ့်နာမည် နှိပ်ပါ</p>
        <div className="grid grid-cols-3 gap-3">
          {staff.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setWho(s);
                setPin("");
                setWrong(false);
              }}
              className={`flex min-h-20 items-center gap-3 rounded px-4 py-3 text-left ${
                who?.id === s.id ? "bg-brand-light ring-[3px] ring-brand" : "bg-white shadow-[var(--shadow-card)]"
              }`}
            >
              <span className="flex h-12 w-12 items-center justify-center rounded bg-canvas text-mut">
                <Icon name="user" size={24} />
              </span>
              <span>
                <span className="block text-lg font-semibold">{s.name}</span>
                <span className="block text-[15px] text-mut">{roleName[s.role]}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="flex flex-col items-center justify-center gap-5 p-8">
        <p className="text-2xl font-semibold">{who ? who.name : "နာမည် အရင်ရွေးပါ"}</p>
        <div className="flex gap-3">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`h-5 w-5 rounded-full border-2 ${wrong ? "border-alert bg-alert" : "border-ink"} ${i < pin.length ? "bg-ink" : ""}`}
            />
          ))}
        </div>
        <p className={`min-h-8 font-semibold ${wrong ? "text-alert" : "text-transparent"}`}>
          နံပါတ် မှားနေတယ်
        </p>
        <div className="grid grid-cols-3 gap-2.5">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((k) => (
            <Key key={k} onClick={() => press(k)} disabled={!who}>
              {k}
            </Key>
          ))}
          <span />
          <Key onClick={() => press("0")} disabled={!who}>
            {0}
          </Key>
          <Key onClick={() => setPin(pin.slice(0, -1))} disabled={!who || !pin}>
            <Icon name="back" size={28} />
          </Key>
        </div>
      </section>
    </main>
  );
}

function Key({ children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      className="num flex h-20 w-24 items-center justify-center rounded bg-canvas text-3xl font-semibold disabled:opacity-40 active:bg-brand-light"
    >
      {children}
    </button>
  );
}
