"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { useClient } from "@/lib/live";
import { roleName } from "@/lib/my";
import { currentZoom, setZoom, ZOOMS } from "@/lib/zoom";

export function PinPad({ staff }: { staff: { id: number; name: string; role: string }[] }) {
  const router = useRouter();
  const [who, setWho] = useState<{ id: number; name: string; role: string } | null>(null);
  const [pin, setPin] = useState("");
  const [problem, setProblem] = useState<"wrong_pin" | "locked" | "remote" | "offline" | null>(null);
  const [secs, setSecs] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (problem !== "locked" || secs <= 0) return;
    const t = setTimeout(() => setSecs(secs - 1), 1000);
    return () => clearTimeout(t);
  }, [problem, secs]);

  const message =
    problem === "wrong_pin"
      ? "နံပါတ် မှားနေတယ်"
      : problem === "locked"
        ? secs > 0
          ? secs > 90
            ? `နောက် ${Math.ceil(secs / 60)} မိနစ်နေမှ ပြန်နှိပ်ပါ`
            : `နောက် ${secs} စက္ကန့်နေမှ ပြန်နှိပ်ပါ`
          : "နံပါတ် ပြန်နှိပ်ပါ"
        : problem === "remote"
          ? "ဆိုင် ဝိုင်ဖိုင် ချိတ်ပြီးမှ ဝင်ပါ"
          : problem === "offline"
            ? "လိုင်းပြတ်နေတယ်။ ဝိုင်ဖိုင် စစ်ပါ"
            : "";

  async function press(k: string) {
    if (busy || !who) return;
    setProblem(null);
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
    if (!res) return setProblem("offline");
    const body = (await res.json().catch(() => null)) as { error?: string; secs?: number } | null;
    if (body?.error === "locked") {
      setSecs(body.secs ?? 60);
      setProblem("locked");
    } else if (body?.error === "remote") setProblem("remote");
    else setProblem("wrong_pin");
  }

  return (
    <main className="flex h-full flex-col bg-white lg:grid lg:grid-cols-[1fr_440px]">
      <section className="min-h-0 flex-1 overflow-y-auto border-line bg-canvas p-4 lg:border-r lg:p-8">
        <h1 className="text-3xl leading-[1.8] font-bold text-brand-dark">ရိုးရာ</h1>
        <p className="mb-3 text-lg text-mut lg:mb-5">ကိုယ့်နာမည် နှိပ်ပါ</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {staff.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setWho(s);
                setPin("");
                setProblem(null);
              }}
              className={`flex min-h-16 items-center gap-3 rounded px-4 py-2 text-left lg:min-h-20 lg:py-3 ${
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
        <Size />
      </section>

      {/* on a phone the dead keypad covered half the names, so it waits for one */}
      <section className={`${who ? "flex" : "hidden sm:flex"} shrink-0 flex-col items-center justify-center gap-3 border-t border-line p-4 lg:gap-5 lg:border-t-0 lg:p-8`}>
        <p className="text-xl leading-[1.8] font-semibold lg:text-2xl">{who ? who.name : "နာမည် အရင်နှိပ်ပါ"}</p>
        <div className="flex gap-3">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`h-5 w-5 rounded-full border-2 ${problem ? "border-alert bg-alert" : "border-ink"} ${i < pin.length ? "bg-ink" : ""}`}
            />
          ))}
        </div>
        <p className="min-h-[1.8em] max-w-[22rem] lg:min-h-[3.6em] text-center leading-[1.8] font-semibold text-alert">{message}</p>
        <div className="grid w-full max-w-[19rem] grid-cols-3 gap-2.5 lg:max-w-[18rem]">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((k) => (
            <Key key={k} onClick={() => press(k)} disabled={!who}>
              <span className="digits">{k}</span>
            </Key>
          ))}
          <span />
          <Key onClick={() => press("0")} disabled={!who}>
            <span className="digits">0</span>
          </Key>
          <Key onClick={() => setPin(pin.slice(0, -1))} disabled={!who || !pin}>
            <Icon name="back" size={28} />
          </Key>
        </div>
      </section>
    </main>
  );
}

// each tablet sets this once. on the login screen so it's there before anyone logs in
function Size() {
  const client = useClient();
  const [z, setZ] = useState<number | null>(null);
  if (!client) return null;
  const now = z ?? currentZoom();
  const at = ZOOMS.indexOf(now);
  const go = (step: number) => {
    const next = ZOOMS[(at < 0 ? ZOOMS.indexOf(1) : at) + step];
    if (!next) return;
    setZoom(next);
    setZ(next);
  };
  const btn = "flex h-12 w-12 items-center justify-center rounded border border-line2 bg-white disabled:opacity-40";
  return (
    <div className="mt-6 flex items-center gap-2 text-mut">
      <span className="leading-[1.8]">စာလုံး အကြီးအသေး</span>
      <button className={btn} onClick={() => go(-1)} disabled={at === 0} aria-label="သေးမယ်">
        <Icon name="minus" size={20} />
      </button>
      <span className="num w-14 text-center font-semibold text-ink">{Math.round(now * 100)}%</span>
      <button className={btn} onClick={() => go(1)} disabled={at === ZOOMS.length - 1} aria-label="ကြီးမယ်">
        <Icon name="plus" size={20} />
      </button>
    </div>
  );
}

function Key({ children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      className="num flex min-h-16 w-full items-center lg:min-h-20 justify-center rounded bg-canvas text-3xl leading-none font-semibold disabled:opacity-40 active:bg-brand-light"
    >
      {children}
    </button>
  );
}
