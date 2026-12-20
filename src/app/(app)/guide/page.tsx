import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { homeFor, me, type Role } from "@/lib/auth";
import { roleName } from "@/lib/my";
import { sections, type Section, type Step } from "./content";
import * as L from "./looks";
import { PrintButton } from "./print-button";

// on paper every role gets its own A4 sheet, so one can be pinned up by the counter it belongs to
const css = `
  @media print {
    @page { size: A4; margin: 12mm; }
    html, body { height: auto !important; background: #fff !important; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
`;

const roles: Role[] = ["waiter", "food", "drink", "cashier", "owner"];

export default async function GuidePage({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const who = await me();
  if (!who) redirect("/login");
  const asked = (await searchParams).r;
  const shown = roles.find((r) => r === asked) ?? who.role;

  return (
    <main className="h-full overflow-y-auto print:h-auto print:overflow-visible">
      <style>{css}</style>
      <header className="sticky top-0 z-10 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-white px-4 py-2 print:hidden">
        <Link href={homeFor(who.role)} className="flex min-h-12 items-center gap-1.5 rounded border border-line2 px-3.5 font-semibold whitespace-nowrap">
          <Icon name="back" size={20} />
          ပြန်
        </Link>
        <h1 className="text-2xl leading-[1.8] font-bold">သုံးနည်း</h1>
        <div className="flex-1" />
        <PrintButton />
      </header>

      <div className="mx-auto max-w-4xl px-4 pb-16 print:max-w-none print:px-0 print:pb-0">
        <nav className="pt-4 print:hidden">
          <p className="mb-2 text-lg font-semibold text-mut">ကိုယ့်တာဝန်ကို ရွေးပါ</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {roles.map((r) => (
              <Link
                key={r}
                href={`/guide?r=${r}`}
                replace
                scroll={false}
                className={`flex min-h-14 items-center justify-center gap-2 rounded border-2 px-3 py-1 text-center text-lg leading-[1.8] font-bold ${
                  r === shown ? "border-ink bg-ink text-white" : "border-line2 bg-white"
                }`}
              >
                {r === who.role && <Icon name="user" size={20} />}
                {roleName[r]}
              </Link>
            ))}
          </div>
          <p className="mt-2 text-lg text-mut">စာရွက် ထုတ်ရင် အကုန် ပါမယ်။ တာဝန် တစ်ခု စာရွက် တစ်ရွက်။</p>
        </nav>

        {sections.map((s, i) => (
          <RoleSection key={s.role} s={s} on={s.role === shown} breakBefore={i > 0} />
        ))}
      </div>
    </main>
  );
}

function RoleSection({ s, on, breakBefore }: { s: Section; on: boolean; breakBefore: boolean }) {
  return (
    <section className={`${on ? "block" : "hidden"} print:block ${breakBefore ? "print:break-before-page" : ""}`}>
      <p className="hidden text-lg text-mut print:block">ရိုးရာ · သုံးနည်း</p>
      <h2 className="mt-6 text-3xl leading-[1.8] font-bold print:mt-0">{roleName[s.role]}</h2>
      {s.lead && <p className="mt-2 rounded bg-white px-4 py-3 text-lg leading-[1.8] font-semibold print:border print:border-line">{s.lead}</p>}
      {s.parts.map((p) => (
        <div key={p.title} className="mt-5 rounded bg-white px-4 pt-3 pb-1 shadow-[var(--shadow-card)] print:mt-4 print:border print:border-line print:shadow-none">
          <h3 className="text-xl leading-[1.8] font-bold break-after-avoid">{p.title}</h3>
          <Steps steps={p.steps} />
        </div>
      ))}
      <div className="mt-5 flex items-start gap-3 rounded bg-white px-4 py-3 shadow-[var(--shadow-card)] break-inside-avoid print:border print:border-line print:shadow-none">
        <Icon name="user" size={24} className="mt-1.5" />
        <div>
          <h3 className="text-xl leading-[1.8] font-bold">ဘယ်သူ့ကို ပြောရမလဲ</h3>
          <p className="text-lg leading-[1.8]">{s.call}</p>
        </div>
      </div>
      <Trouble owner={s.role === "owner"} />
    </section>
  );
}

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="divide-y divide-line">
      {steps.map((st, i) => (
        <li key={i} className="flex gap-3 py-3 break-inside-avoid print:py-2">
          <span className="num digits flex min-h-9 min-w-9 shrink-0 items-center justify-center self-start rounded-full bg-canvas text-lg leading-none font-bold">
            {i + 1}
          </span>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-3">
            <p className="min-w-0 flex-1 basis-72 text-lg leading-[1.8]">{st.t}</p>
            {st.look && <div className="max-w-full">{st.look}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

// the same for everyone, the only difference is who walks over to the laptop
function Trouble({ owner }: { owner: boolean }) {
  const steps: Step[] = [
    { t: "ဒါ ပေါ်ရင် တက်ဘလက်က ဆိုင် ဝိုင်ဖိုင်နဲ့ ချိတ်ထားလား စစ်ပါ။ ပြန်ချိတ်မိရင် အလိုလို ပျောက်သွားမယ်။", look: <L.OfflineBar /> },
    { t: "မပို့ရသေးတဲ့ အော်ဒါ မပျောက်ဘူး။ လိုင်း ပြန်လာမှ ပို့မယ် ပြန်နှိပ်ပါ။" },
    { t: "တက်ဘလက် ဟန်းနေရင် (နှိပ်လို့ မရရင်) ရိုးရာ ကို ပိတ်ပြီး ပြန်ဖွင့်ပါ။ ရိုးရာ အိုင်ကွန် မရှိသေးတဲ့ တက်ဘလက်ဆိုရင် Chrome ကို ပိတ်ပြီး ပြန်ဖွင့်ပါ။ အဲဒါနဲ့လည်း မရရင် တက်ဘလက်ကို ပိတ်ပြီး ပြန်ဖွင့်ပါ။" },
    owner
      ? { t: "တက်ဘလက် အကုန်လုံး တစ်ပြိုင်တည်း လိုင်းပြတ်ရင် ကွန်ပျူတာ ဖွင့်ထားလား၊ အားသွင်းကြိုး ထိုးထားလား၊ ဝိုင်ဖိုင်စက် မီး လင်းနေလား စစ်ပါ။" }
      : { t: "တက်ဘလက် အကုန်လုံး တစ်ပြိုင်တည်း လိုင်းပြတ်ရင် ဆိုင်က ကွန်ပျူတာ ဒါမှမဟုတ် ဝိုင်ဖိုင်စက် ပိတ်သွားတာ။ ဆိုင်ရှင်ကို ချက်ချင်း ပြောပါ။" },
    { t: "လိုင်း ပြန်မလာခင် အော်ဒါကို စက္ကူပေါ် ရေးမှတ်ပါ။" },
  ];
  return (
    <div className="mt-5 rounded border-2 border-alert bg-white px-4 pt-3 pb-1 print:mt-4">
      <h3 className="flex items-center gap-2 text-xl leading-[1.8] font-bold">
        <Icon name="alert" size={24} />
        အဆင်မပြေရင်
      </h3>
      <Steps steps={steps} />
    </div>
  );
}
