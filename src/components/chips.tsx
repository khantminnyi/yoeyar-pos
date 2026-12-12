import type { PickedOption } from "@/lib/shop";

// variations in grey, remarks in blue. remarks are the thing that gets
// forgotten when people shout, so they have to stand out everywhere
export function Chips({ options, note, big }: { options: PickedOption[]; note: string | null; big?: boolean }) {
  // the usual choice (normal sweetness, hot) is noise, only show what differs
  const shown = options.filter((o) => !o.isDefault);
  if (shown.length === 0 && !note) return null;
  const size = big ? "text-[15px] px-2" : "text-[13px] px-1.5";
  return (
    <div className="mt-0.5 flex flex-wrap gap-1">
      {shown.map((o) => (
        <span key={o.group + o.name} className={`rounded-sm bg-[#eef1f0] leading-[1.7] text-[#3d4641] ${size}`}>
          {o.name}
        </span>
      ))}
      {note && <span className={`rounded-sm bg-note-light leading-[1.7] font-semibold text-note ${size}`}>{note}</span>}
    </div>
  );
}
