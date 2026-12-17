import { Icon } from "@/components/icons";
import type { PickedOption } from "@/lib/shop";

// remarks and parcel are what gets missed, so here they get whole bars at the size of the dish name.
// row puts them side by side, for the cancel box where height is short
export function Remarks({ options, note, parcel, row }: { options: PickedOption[]; note: string | null; parcel: boolean; row?: boolean }) {
  const shown = options.filter((o) => !o.isDefault);
  if (shown.length === 0 && !note && !parcel) return null;
  return (
    <div className={row ? "mt-1 flex flex-wrap gap-1.5" : "mt-1 space-y-1"}>
      {parcel && (
        <p className="flex items-center gap-2 rounded-sm bg-ink px-3 text-xl leading-[1.8] font-bold text-white">
          <Icon name="bag" size={22} />
          ပါဆယ်
        </p>
      )}
      {shown.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {shown.map((o) => (
            <span key={o.group + o.name} className="rounded-sm bg-[#e9eeeb] px-2.5 text-[17px] leading-[1.8] font-semibold text-[#38423d]">
              {o.name}
            </span>
          ))}
        </div>
      )}
      {note && (
        <p className="flex items-start gap-2 rounded-sm border-l-4 border-note bg-note-light px-3 text-xl leading-[1.8] font-bold text-note">
          <Icon name="note" size={22} className="mt-[7px] shrink-0" />
          {note}
        </p>
      )}
    </div>
  );
}
