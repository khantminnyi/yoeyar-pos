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
    <main className="grid h-full grid-cols-[1fr_420px] bg-white">
      <section className="overflow-auto border-r border-line p-8">
        <h1 className="text-2xl font-bold text-brand-dark">ရိုးရာ</h1>
        <p className="mb-5 text-mut">ကိုယ့်နာမယ် နှိပ်ပါ</p>
        <div className="grid grid-cols-3 gap-3">
          {staff.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setWho(s);
                setPin("");
                setWrong(false);
              }}
              className={`flex items-center gap-3 rounded border px-4 py-3 text-left ${
                who?.id === s.id ? "border-brand bg-brand-light shadow-[inset_0_0_0_1px_var(--color-brand)]" : "border-line bg-white"
              }`}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded bg-canvas text-mut">
                <Icon name="user" />
              </span>
              <span>
                <span className="block text-lg font-semibold">{s.name}</span>
                <span className="block text-[13px] text-mut">{roleName[s.role]}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="flex flex-col items-center justify-center gap-5 p-8">
        <p className="text-lg font-semibold">{who ? who.name : "နာမယ် အရင်ရွေးပါ"}</p>
        <div className="flex gap-3">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`h-4 w-4 rounded-full border-2 ${wrong ? "border-alert bg-alert" : "border-ink"} ${i < pin.length ? "bg-ink" : ""}`}
            />
          ))}
        </div>
        <p className={`min-h-7 text-[14px] font-semibold ${wrong ? "text-alert" : "text-transparent"}`}>
          နံပါတ် မှားနေတယ်
        </p>
        <div className="grid grid-cols-3 gap-2">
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
            <Icon name="back" size={22} />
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
      className="flex h-[72px] w-[88px] items-center justify-center rounded border border-line2 bg-white text-2xl font-semibold disabled:opacity-40 active:bg-brand-light"
    >
      {children}
    </button>
  );
}
