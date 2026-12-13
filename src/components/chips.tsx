import type { PickedOption } from "@/lib/shop";
import { Icon } from "./icons";

// variations in grey, remarks in purple. remarks are the thing that gets
// forgotten when people shout, so they have to stand out everywhere
export function Chips({ options, note, parcel, big }: { options: PickedOption[]; note: string | null; parcel?: boolean; big?: boolean }) {
  // the usual choice (normal sweetness, hot) is noise, only show what differs
  const shown = options.filter((o) => !o.isDefault);
  if (shown.length === 0 && !note && !parcel) return null;
  const size = big ? "text-[17px] px-2.5" : "text-[15px] px-2";
  return (
    <div className="mt-1 flex flex-wrap gap-1.5">
      {parcel && (
        <span className={`flex items-center gap-1 rounded-sm bg-ink leading-[1.75] font-semibold text-white ${size}`}>
          <Icon name="bag" size={big ? 16 : 14} />
          ပါဆယ်
        </span>
      )}
      {shown.map((o) => (
        <span key={o.group + o.name} className={`rounded-sm bg-[#e9eeeb] leading-[1.75] text-[#38423d] ${size}`}>
          {o.name}
        </span>
      ))}
      {note && <span className={`rounded-sm bg-note-light leading-[1.75] font-semibold text-note ${size}`}>{note}</span>}
    </div>
  );
}
