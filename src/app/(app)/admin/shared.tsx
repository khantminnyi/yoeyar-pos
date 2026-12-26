import { Icon } from "@/components/icons";
import { act, ActError } from "@/lib/live";

export const send = <T = Record<string, unknown>>(body: Record<string, unknown>) => act<T>(body, "/api/admin");

const errors: Record<string, string | ((extra: Record<string, unknown>) => string)> = {
  no_name: "နာမည် ထည့်ပါ",
  too_long: (x) => `စာလုံး များလွန်းတယ်၊ ${x.max} လုံးအထိပဲ`,
  bad_price: "ဈေး မှားနေတယ်",
  bad_pieces: "2 ကနေ 50 အတွင်း ထည့်ပါ",
  below_zero: "လျှော့ဈေးက မူလဈေးထက် များနေတယ်",
  uneven: "ဈေးကို ဒီအရေအတွက်နဲ့ စားလို့ မပြတ်ဘူး",
  no_price: "ဈေး ထည့်ပါ",
  empty_group: "ရွေးစရာ မပါဘူး",
  two_defaults: "တစ်ခုပဲ ရွေးရတဲ့ အုပ်စုမှာ ပုံမှန် တစ်ခုပဲ ထားပါ",
  too_many: (x) => `များလွန်းတယ်၊ ${x.max} ခုအထိပဲ`,
  item_ordered: "အော်ဒါမှာ ပါဖူးလို့ ဖျက်လို့ မရဘူး၊ ဖျောက်ထားလို့ပဲ ရတယ်",
  category_ordered: (x) => `အထဲက ${x.count} ခုက အော်ဒါမှာ ပါဖူးလို့ ဖျက်လို့ မရဘူး`,
  has_orders: "အော်ဒါ ရှိနေပြီမို့ မီနူးတစ်ခုလုံး ဖျက်လို့ မရတော့ဘူး",
  backup_failed: "အရန်ဖိုင် သိမ်းမရလို့ ဘာမှ မဖျက်ထားဘူး",
  last_owner: "ဆိုင်ရှင် တစ်ယောက်တော့ ရှိရမယ်",
  self: "ကိုယ့်ကိုယ်ကို ထွက်သွားပြီလို့ မှတ်လို့ မရဘူး",
  bad_pin: "နံပါတ်က ဂဏန်း 4 လုံး ဖြစ်ရမယ်",
  bad_count: (x) => `စားပွဲ 1 ကနေ ${x.max} အထိပဲ`,
  table_busy: (x) => `စားပွဲ ${((x.labels as string[]) ?? []).join("၊ ")} မှာ အော်ဒါရှိနေလို့ ဖြုတ်လို့ မရဘူး`,
  last_method: "ငွေပေးနည်း တစ်ခုတော့ ထားရမယ်",
  no_item: "ဒီအမယ် မရှိတော့ဘူး၊ စာမျက်နှာ ပြန်ဖွင့်ပါ",
  no_category: "ဒီအမျိုးအစား မရှိတော့ဘူး၊ စာမျက်နှာ ပြန်ဖွင့်ပါ",
};

export function errorText(e: unknown) {
  if (e instanceof ActError) {
    const t = errors[e.code];
    if (typeof t === "function") return t((e.extra ?? {}) as Record<string, unknown>);
    if (t) return t;
  }
  return "မသွားဘူး။ ပြန်နှိပ်ပါ";
}

export const errorField = (e: unknown) => ((e instanceof ActError && (e.extra as { field?: string } | null)?.field) || null);

// no width in box, tailwind puts w-full after w-28 so a second width class would just lose
export const box = "min-h-12 rounded border border-line2 bg-white px-3 py-1.5 leading-[1.9] outline-none focus:border-brand";
export const field = `w-full ${box}`;
export const wrong = "!border-alert";
export const press = "transition-transform active:scale-[0.98] disabled:opacity-50";
export const btn = `flex min-h-12 items-center justify-center gap-1.5 rounded border border-line2 bg-white px-3 py-1.5 font-semibold whitespace-nowrap ${press}`;
export const primary = `flex min-h-12 items-center justify-center gap-1.5 rounded bg-brand px-5 py-1.5 font-bold whitespace-nowrap text-white ${press}`;
// ! because it sits on top of btn, which is already white
export const pick = (on: boolean) => (on ? "!border-ink !bg-ink !text-white" : "border-line2 bg-white");

// a burmese keyboard types ၁၅၀၀
export const digits = (s: string, max = 8) =>
  s
    .replace(/[၀-၉]/g, (c) => String(c.charCodeAt(0) - 0x1040))
    .replace(/\D/g, "")
    .slice(0, max);

export const onEnter = (e: React.KeyboardEvent, run: () => void) => {
  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
  e.preventDefault();
  run();
};

export function focusField(root: HTMLElement | null, name: string, nth = 0) {
  const el = root?.querySelector(`[data-field="${name}"]`);
  el?.scrollIntoView({ block: "nearest" });
  el?.querySelectorAll("input")[nth]?.focus();
}

export function FieldError({ text }: { text?: string | null }) {
  if (!text) return null;
  return (
    <p className="mt-1 flex items-start gap-1.5 text-[14px] leading-[1.8] font-semibold text-alert">
      <Icon name="alert" size={16} className="mt-1.5 shrink-0" />
      {text}
    </p>
  );
}

export function Banner({ text }: { text?: string | null }) {
  if (!text) return null;
  return <p className="rounded bg-alert px-3 py-2 font-semibold text-white">{text}</p>;
}
