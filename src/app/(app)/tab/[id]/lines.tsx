"use client";

import { Chips } from "@/components/chips";
import { Icon, type IconName } from "@/components/icons";
import { StatusPill } from "@/components/status";
import type { Draft } from "@/lib/draft";
import { lineTimes } from "@/lib/lines";
import { kyat, wait } from "@/lib/my";
import type { Line, MenuItem } from "@/lib/views";
import { UsedCount } from "./used";

// a new row or the buttons under a tapped one can land below the fold on a long order
const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

export function HeadBtn({ icon, onClick, disabled, children }: { icon: IconName; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="flex min-h-14 min-w-0 flex-col items-center justify-center rounded bg-canvas px-1 text-[15px] leading-[1.8] font-semibold whitespace-nowrap transition-transform active:scale-[0.98] disabled:opacity-40"
    >
      <Icon name={icon} size={20} className="text-brand-dark" />
      {children}
    </button>
  );
}

export function RoundHead({ round, latest, onRepeat }: { round: number; latest: boolean; onRepeat?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2 bg-canvas px-4 py-1">
      <span className="text-[15px] leading-[1.8] font-semibold text-mut">
        အကြိမ် {round}
        {latest && <b className="ml-2 inline-block whitespace-nowrap text-ink">နောက်ဆုံးမှာတာ</b>}
      </span>
      {onRepeat && (
        <button
          onClick={onRepeat}
          className="flex min-h-12 items-center gap-1.5 rounded px-3 text-[15px] font-semibold whitespace-nowrap text-brand-dark transition-transform active:scale-[0.98]"
        >
          <Icon name="layers" size={18} />
          ဒီအတိုင်း ထပ်မှာ
        </button>
      )}
    </div>
  );
}

export function SentLine({
  l,
  now,
  open,
  onTap,
  onLess,
  onMore,
  onChange,
  onCancel,
}: {
  l: Line;
  now: number;
  open: boolean;
  onTap: () => void;
  onLess: () => void;
  onMore: () => void;
  onChange: () => void;
  onCancel: () => void;
}) {
  const left = l.qty - l.pendingCancel;
  const canTouch = (l.status === "queued" || l.status === "ready") && left > 0;
  const dead = l.status === "cancelled";
  const done = l.status === "served";
  const age = l.status === "queued" ? wait(l.createdAt, now) : "ok";

  return (
    <div className={`border-b border-line px-3 py-2.5 transition-colors ${open ? "bg-brand-light" : l.pendingCancel > 0 && !l.changing ? "bg-cancel-light/60" : { ok: "", slow: "bg-slow-light", late: "bg-late-light" }[age]}`}>
      <button onClick={canTouch ? onTap : undefined} className="-my-2.5 grid w-full grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-x-2 py-2.5 text-left">
        <span className={`num text-lg font-bold ${dead ? "text-faint line-through" : done ? "font-normal text-mut" : ""}`}>{dead ? 0 : l.qty}</span>
        <span className={`min-w-0 text-[17px] leading-[1.8] ${dead ? "text-faint line-through" : done ? "text-mut" : "font-semibold"}`}>{l.name}</span>
        <StatusPill l={l} />
        {!dead && (
          <span className="col-span-2 col-start-2 min-w-0">
            <Chips options={l.options} note={l.note} parcel={l.parcel} />
          </span>
        )}
        <span className="col-start-2 min-w-0 text-[14px] leading-[1.8] text-mut">
          {lineTimes(l, now).map((t, i, all) => (
            // the last one is how long it has been waiting
            <span key={i} className={`mr-2.5 inline-block whitespace-nowrap ${age !== "ok" && i === all.length - 1 ? `font-bold ${age === "late" ? "text-late" : "text-slow"}` : ""}`}>
              {t}
            </span>
          ))}
        </span>
        {!dead && (
          <span className="text-right leading-[1.8]">
            <b className="num block whitespace-nowrap">{kyat(l.unitPrice * l.qty)}</b>
            {l.qty > 1 && <span className="num block text-[13px] whitespace-nowrap text-mut">{kyat(l.unitPrice)} စီ</span>}
          </span>
        )}
      </button>
      {l.pieces > 0 && done && <UsedCount l={l} />}
      {open && (
        <div ref={intoView} className="anim-in mt-2.5 grid grid-cols-[repeat(4,auto)] gap-1.5">
          <Act onClick={onLess} disabled={left < 1} icon="minus">
            တစ်ခုလျှော့
          </Act>
          <Act onClick={onMore} icon="plus">
            တစ်ခုတိုး
          </Act>
          <Act onClick={onChange} icon="edit">
            ပြင်မယ်
          </Act>
          <Act onClick={onCancel} icon="trash" red>
            ဖျက်မယ်
          </Act>
        </div>
      )}
    </div>
  );
}

function Act({ children, red, icon, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { red?: boolean; icon: IconName }) {
  return (
    <button
      {...rest}
      className={`flex min-h-16 min-w-0 flex-col items-center justify-center rounded border bg-white px-1 text-[15px] leading-[1.8] font-semibold whitespace-nowrap transition-transform active:scale-[0.98] disabled:opacity-40 ${
        red ? "border-cancel/40 text-cancel" : "border-line2"
      }`}
    >
      <Icon name={icon} size={20} />
      {children}
    </button>
  );
}

// item is undefined when the owner took it off the menu while it sat in the draft
export function DraftRow({
  d,
  item,
  out,
  frozen,
  onMinus,
  onPlus,
  onQty,
  onEdit,
  onRemove,
}: {
  d: Draft;
  item: MenuItem | undefined;
  out: boolean;
  frozen: boolean;
  onMinus: () => void;
  onPlus: () => void;
  onQty: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const opts = item?.groups.flatMap((g) => g.options.map((o) => ({ ...o, group: g.name }))).filter((o) => d.optionIds.includes(o.id)) ?? [];
  return (
    <div ref={intoView} className={`anim-in flex items-center gap-2 border-b border-line px-3 py-2.5 ${out ? "border-l-4 border-l-alert bg-canvas" : "bg-[#fafcf8]"}`}>
      <div className={`flex shrink-0 items-center overflow-hidden rounded border border-line2 bg-white ${frozen ? "opacity-50" : ""}`}>
        <button
          disabled={frozen}
          onClick={onMinus}
          className="flex min-h-12 w-12 items-center justify-center transition-transform active:scale-[0.96]"
          aria-label={d.qty > 1 ? "လျှော့" : "ဖယ်မယ်"}
        >
          {d.qty > 1 ? <Icon name="minus" size={20} /> : <Icon name="trash" size={20} />}
        </button>
        <button disabled={frozen} onClick={onQty} className="num min-h-12 w-12 text-center text-xl font-bold underline decoration-line2 decoration-2 underline-offset-4" aria-label="အရေအတွက် ပြင်မယ်">
          {d.qty}
        </button>
        <button disabled={frozen} onClick={onPlus} className="flex min-h-12 w-12 items-center justify-center transition-transform active:scale-[0.96]" aria-label="တိုး">
          <Icon name="plus" size={20} />
        </button>
      </div>
      {item ? (
        <button className="flex min-h-12 min-w-0 flex-1 items-center gap-2 text-left" disabled={frozen} onClick={onEdit}>
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] leading-[1.8] font-semibold">{item.name}</span>
            {out && (
              <span className="mt-0.5 inline-flex items-center gap-1 rounded-sm bg-alert px-2 text-[15px] leading-[1.8] font-semibold text-white">
                <Icon name="ban" size={14} />
                ကုန်ပြီ
              </span>
            )}
            <Chips options={opts} note={d.note || null} parcel={d.parcel} />
            {!out && item.slow > 0 && (
              <span className="mt-0.5 flex items-start gap-1.5 text-[15px] leading-[1.8] font-semibold">
                <Icon name="clock" size={16} className="mt-1.5 shrink-0" />
                {item.slow} မိနစ်လောက် ကြာမယ်။ ဧည့်သည်ကို ပြောပါ
              </span>
            )}
          </span>
          <Icon name="edit" size={18} className="shrink-0 text-faint" />
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="min-w-0 flex-1 text-[17px] leading-[1.8] font-semibold">မီနူးမှာ မရှိတော့ဘူး</span>
          <button onClick={onRemove} className="flex min-h-12 w-12 shrink-0 items-center justify-center rounded bg-white" aria-label="ဖယ်မယ်">
            <Icon name="trash" size={20} />
          </button>
        </div>
      )}
    </div>
  );
}
