import { Icon, type IconName } from "./icons";
import type { Line } from "@/lib/views";

type Look = { icon: IconName; text: string; cls: string };

// one picture and one colour per state, used everywhere a line shows up
export function lineLook(l: Pick<Line, "status" | "qty" | "pendingCancel" | "station"> & { changing?: boolean }): Look {
  if (l.changing) return { icon: "hourglass", text: "ပြောင်းဖို့ စောင့်နေ", cls: "border border-ink text-ink" };
  if (l.pendingCancel > 0) {
    return {
      icon: "hourglass",
      text: `${l.pendingCancel < l.qty ? `${l.pendingCancel} ခု ` : ""}ဖျက်ဖို့ စောင့်နေ`,
      cls: "bg-cancel-light text-cancel",
    };
  }
  switch (l.status) {
    case "queued":
      // the tea counter "brews", the kitchen "makes"
      return { icon: "pot", text: l.station === "drink" ? "ဖျော်နေတုန်း" : "လုပ်နေတုန်း", cls: "bg-wait-light text-wait" };
    case "ready":
      return { icon: "cloche", text: "ရပြီ", cls: "bg-ready-light text-ready" };
    case "served":
      return { icon: "checkCircle", text: "ပေးပြီး", cls: "text-mut" };
    default:
      return { icon: "xCircle", text: "ဖျက်ပြီး", cls: "text-cancel" };
  }
}

export function StatusPill({ l }: { l: Pick<Line, "status" | "qty" | "pendingCancel" | "station"> & { changing?: boolean } }) {
  const s = lineLook(l);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded px-2.5 py-0.5 text-[15px] font-semibold whitespace-nowrap ${s.cls}`}>
      <Icon name={s.icon} size={18} />
      {s.text}
    </span>
  );
}
