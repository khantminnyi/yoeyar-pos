import Link from "next/link";
import { Icon } from "@/components/icons";
import { me, shopDb } from "@/lib/auth";
import { groupLines, yangonDate, yangonTime } from "@/lib/lines";
import { kyat, tableName } from "@/lib/my";
import { receiptFor } from "@/lib/receipt";
import { PrintButton } from "../print-button";

const back = "flex min-h-14 items-center justify-center gap-2 rounded border border-line2 bg-white px-6 text-lg font-semibold whitespace-nowrap";

function Nothing({ text }: { text: string }) {
  return (
    <main className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-lg leading-[1.8] font-semibold">{text}</p>
      <Link href="/tables" className="flex min-h-12 items-center rounded bg-brand px-5 font-bold text-white">
        စားပွဲတွေ
      </Link>
    </main>
  );
}

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const who = await me();
  const id = Number((await params).id);
  if (!who) return <Nothing text="ပြန်ဝင်ပါ" />;
  const found = Number.isInteger(id) ? receiptFor(shopDb(), id, who) : ({ error: "not_found" } as const);
  if ("error" in found) return <Nothing text={found.error === "not_found" ? "ဒီဘီလ် မတွေ့ဘူး" : "ဒါ ငွေကိုင်အတွက်ပဲ"} />;

  const r = found.receipt;
  const { settings: s } = r;
  const rows = groupLines(r.lines);
  const at = r.paid?.at ?? r.openedAt;
  // the roll width is the whole point of the page, so it is set in mm for the screen and the printer both.
  // the length depends on the bill, the print button works that out
  const css = `
    @page { margin: 0; }
    .paper { width: ${s.paperMm}mm; }
    @media print {
      html, body { height: auto !important; background: #fff !important; }
      main { height: auto !important; overflow: visible !important; background: #fff !important; }
      .paper { box-shadow: none !important; margin: 0 !important; }
    }
  `;

  return (
    <main className="h-full overflow-y-auto bg-canvas">
      <style>{css}</style>
      <div className="flex flex-wrap items-center justify-center gap-3 p-4 print:hidden">
        <Link href={r.paid ? "/paid" : `/tab/${r.tabId}`} className={back}>
          <Icon name="back" size={22} />
          ပြန်
        </Link>
        <PrintButton paperMm={s.paperMm} />
      </div>

      <article className="paper mx-auto mb-8 max-w-full bg-white px-[3mm] py-[4mm] text-[14px] leading-[1.8] text-black shadow-[var(--shadow-card)]">
        <header className="text-center">
          <h1 className="text-[18px] leading-[1.8] font-bold">{s.shopName}</h1>
          {s.address && <p className="break-words">{s.address}</p>}
          {s.phone && <p className="num break-words">{s.phone}</p>}
        </header>

        {!r.paid && (
          <p className="my-2 border-2 border-black px-2 text-center font-bold">
            စစ်ဖို့ ဘီလ်ပါ။ ငွေ မရှင်းရသေးဘူး
          </p>
        )}

        <div className="mt-2 border-y border-dashed border-black py-1">
          <p className="font-bold">{tableName(r.label, r.kind)}</p>
          <p className="num">
            {yangonDate(at)} {yangonTime(at)}
          </p>
        </div>

        <ul className="py-1">
          {rows.map((l) => {
            const shown = l.options.filter((o) => !o.isDefault).map((o) => o.name);
            if (l.parcel) shown.unshift("ပါဆယ်");
            const off = l.takenOff ?? 0;
            return (
              <li key={l.id} className="break-inside-avoid py-0.5">
                <p className="font-semibold break-words">{l.name}</p>
                {shown.length > 0 && <p className="break-words">{shown.join(" · ")}</p>}
                {l.qty > 0 && (
                  <p className="num flex justify-between gap-2">
                    <span>
                      {l.qty} x {kyat(l.unitPrice)}
                    </span>
                    <b>{kyat(l.unitPrice * l.qty)}</b>
                  </p>
                )}
                {off > 0 && (
                  <p className="num flex justify-between gap-2 line-through">
                    <span>
                      {off} x {kyat(l.unitPrice)}
                    </span>
                    <span>{kyat(l.unitPrice * off)}</span>
                  </p>
                )}
              </li>
            );
          })}
        </ul>

        <p className="flex items-baseline justify-between gap-2 border-y-2 border-black py-1 text-[17px] font-bold">
          <span>စုစုပေါင်း</span>
          <span className="num">{kyat(r.total)} ကျပ်</span>
        </p>

        {r.paid ? (
          <div className="mt-1">
            <p>
              {r.paid.method && `${r.paid.method} နဲ့ `}ရှင်းပြီး · <span className="num">{yangonTime(r.paid.at)}</span>
            </p>
            {r.paid.by && <p>ငွေယူတဲ့သူ - {r.paid.by}</p>}
          </div>
        ) : (
          s.payNote && <p className="num mt-1 break-words whitespace-pre-line">{s.payNote}</p>
        )}

        {s.thanks && <p className="mt-3 text-center break-words">{s.thanks}</p>}
      </article>
    </main>
  );
}
