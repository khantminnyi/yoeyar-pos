import { Chips } from "@/components/chips";
import { Icon, type IconName } from "@/components/icons";
import { StatusPill } from "@/components/status";
import { Remarks } from "../kitchen/remarks";

// drawings of the real buttons, same classes as the screens so staff can match them.
// spans, not buttons, so nobody presses a picture and wonders why nothing happens

export function Look({ children, col }: { children: React.ReactNode; col?: boolean }) {
  return (
    <span aria-hidden className={`pointer-events-none flex flex-wrap items-center gap-2 select-none ${col ? "flex-col items-start" : ""}`}>
      {children}
    </span>
  );
}

function Btn({ cls, icon, size = 20, iconCls, children }: { cls: string; icon?: IconName; size?: number; iconCls?: string; children?: React.ReactNode }) {
  return (
    <span className={cls}>
      {icon && <Icon name={icon} size={size} className={iconCls} />}
      {children}
    </span>
  );
}

const brandBig = "flex min-h-16 items-center justify-center gap-2.5 rounded bg-brand px-6 text-xl font-bold whitespace-nowrap text-white";
const brand = "flex min-h-12 items-center justify-center gap-2 rounded bg-brand px-5 text-lg font-bold whitespace-nowrap text-white";
const plain = "flex min-h-12 items-center justify-center gap-1.5 rounded border border-line2 bg-white px-3.5 font-semibold whitespace-nowrap";
const head = "flex min-h-14 min-w-[72px] flex-col items-center justify-center rounded bg-canvas px-2 text-[15px] leading-[1.8] font-semibold whitespace-nowrap";
const act = "flex min-h-16 min-w-[84px] flex-col items-center justify-center rounded border bg-white px-2 text-[15px] leading-[1.8] font-semibold whitespace-nowrap";

export const Brand = ({ icon, children, big }: { icon: IconName; children: React.ReactNode; big?: boolean }) => (
  <Btn cls={big ? brandBig : brand} icon={icon} size={big ? 24 : 22}>
    {children}
  </Btn>
);

export const Plain = ({ icon, children, red }: { icon?: IconName; children: React.ReactNode; red?: boolean }) => (
  <Btn cls={`${plain} ${red ? "text-cancel" : ""}`} icon={icon}>
    {children}
  </Btn>
);

export const Red = ({ icon, children }: { icon: IconName; children: React.ReactNode }) => (
  <Btn cls="flex min-h-14 items-center justify-center gap-2 rounded bg-cancel px-5 text-lg font-bold whitespace-nowrap text-white" icon={icon}>
    {children}
  </Btn>
);

export function NameCard({ role }: { role: string }) {
  return (
    <span className="flex min-h-16 min-w-[220px] items-center gap-3 rounded bg-brand-light px-4 py-2 ring-[3px] ring-brand">
      <span className="flex min-h-12 min-w-12 items-center justify-center rounded bg-canvas text-mut">
        <Icon name="user" size={24} />
      </span>
      <span>
        <span className="block text-lg font-semibold">ကိုယ့်နာမည်</span>
        <span className="block text-[15px] text-mut">{role}</span>
      </span>
    </span>
  );
}

export function PinDots() {
  return (
    <span className="flex gap-3">
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className={`h-5 w-5 rounded-full border-2 border-ink ${i < 2 ? "bg-ink" : ""}`} />
      ))}
    </span>
  );
}

export function FreeTile() {
  return (
    <span className="flex min-h-[136px] w-[150px] flex-col items-start justify-between rounded border-2 border-dashed border-line2 bg-canvas p-3">
      <span className="num digits text-4xl leading-none font-bold text-faint">5</span>
      <span className="flex items-center gap-1 font-semibold whitespace-nowrap text-mut">
        <Icon name="plus" size={18} />
        အော်ဒါယူမယ်
      </span>
    </span>
  );
}

export function OutTile() {
  return (
    <span className="flex min-h-[104px] w-[150px] flex-col justify-between gap-1 rounded border-2 border-dashed border-line2 p-3">
      <span className="text-lg leading-[1.8] font-semibold text-faint">မုန့်ဟင်းခါး</span>
      <span className="flex items-center gap-1 font-semibold whitespace-nowrap text-mut">
        <Icon name="ban" size={17} />
        ကုန်ပြီ
      </span>
    </span>
  );
}

export function DineParcel() {
  const seg = (on: boolean) =>
    `flex min-h-14 min-w-[130px] items-center justify-center gap-2 rounded border-2 px-3 text-lg font-semibold whitespace-nowrap ${on ? "border-ink bg-ink text-white" : "border-line bg-white"}`;
  return (
    <span className="flex gap-2">
      <Btn cls={seg(false)} icon="dine" size={22}>
        ဆိုင်မှာစား
      </Btn>
      <Btn cls={seg(true)} icon="bag" size={22}>
        ပါဆယ်
      </Btn>
    </span>
  );
}

export const NoteChips = () => <Chips options={[]} note="အချိုလျှော့" parcel big />;

export const KitchenNotes = () => (
  <div className="w-[300px] max-w-full">
    <Remarks options={[]} note="အချိုလျှော့" parcel />
  </div>
);

export const Repeat = () => (
  <span className="flex rounded bg-canvas px-1">
    <Btn cls="flex min-h-12 items-center gap-1.5 rounded px-3 text-[15px] font-semibold whitespace-nowrap text-brand-dark" icon="layers" size={18}>
      ဒီအတိုင်း ထပ်မှာ
    </Btn>
  </span>
);

const pill = (status: "queued" | "ready" | "served", pendingCancel = 0) => (
  <StatusPill l={{ status, qty: 1, pendingCancel, station: "food" }} />
);
export const Making = () => pill("queued");
export const Ready = () => pill("ready");
export const Served = () => pill("served");
export const AskedCancel = () => pill("queued", 1);

export function ReadyHead() {
  return (
    <span className="flex items-center gap-2 rounded bg-ready px-4 py-2 text-lg font-bold whitespace-nowrap text-white">
      <Icon name="cloche" size={22} />
      ရပြီ၊ ယူသွားပါ
    </span>
  );
}

export const Serve = () => (
  <Btn cls="flex w-[76px] flex-col items-center justify-center gap-0.5 rounded bg-ready px-1 py-2 text-[15px] font-bold whitespace-nowrap text-white" icon="check" size={26}>
    ပေးပြီးပြီ
  </Btn>
);

export const AskBill = () => (
  <Btn cls="flex min-h-12 items-center justify-center gap-2 rounded border-2 border-ink px-5 font-bold whitespace-nowrap" icon="receipt">
    ဘီလ်တောင်းတယ်
  </Btn>
);

export function Stepper() {
  const cell = "flex min-h-12 w-12 items-center justify-center";
  return (
    <span className="flex items-center overflow-hidden rounded border border-line2 bg-white">
      <span className={cell}>
        <Icon name="trash" size={20} className="text-cancel" />
      </span>
      <span className={`num ${cell} text-xl font-bold underline decoration-line2 decoration-2 underline-offset-4`}>1</span>
      <span className={cell}>
        <Icon name="plus" size={20} />
      </span>
    </span>
  );
}

export function LineActs() {
  return (
    <span className="flex flex-wrap gap-1.5">
      <Btn cls={`${act} border-line2`} icon="minus">
        တစ်ခုလျှော့
      </Btn>
      <Btn cls={`${act} border-line2`} icon="plus">
        တစ်ခုတိုး
      </Btn>
      <Btn cls={`${act} border-line2`} icon="edit">
        ပြင်မယ်
      </Btn>
      <Btn cls={`${act} border-cancel/40 text-cancel`} icon="trash">
        ဖျက်မယ်
      </Btn>
    </span>
  );
}

export function HeadBtns({ only }: { only?: ("move" | "merge" | "split" | "note")[] }) {
  const all = [
    ["move", "move", "ရွှေ့"],
    ["merge", "merge", "ပေါင်း"],
    ["split", "split", "ခွဲ"],
    ["note", "note", "မှတ်ချက်"],
  ] as const;
  return (
    <span className="flex flex-wrap gap-1.5">
      {all
        .filter(([k]) => !only || only.includes(k))
        .map(([k, icon, label]) => (
          <span key={k} className={head}>
            <Icon name={icon} size={20} className="text-brand-dark" />
            {label}
          </span>
        ))}
    </span>
  );
}

export function OutRow() {
  return (
    <span className="flex flex-wrap items-center gap-2 rounded bg-alert px-3 py-2 leading-[1.8] font-semibold text-white">
      <span>ကုန်တာ ပါနေတယ်။ ဖယ်ပြီးမှ ပို့ပါ</span>
      <Btn cls="flex min-h-12 items-center gap-1.5 rounded bg-white px-4 whitespace-nowrap text-ink" icon="trash" size={18}>
        ဖယ်မယ်
      </Btn>
    </span>
  );
}

export function OfflineBar() {
  return (
    <span className="flex items-center justify-center gap-2 rounded bg-alert px-4 py-1.5 font-semibold text-white">
      <Icon name="wifiOff" size={18} />
      လိုင်းပြတ်နေတယ်။ ဝိုင်ဖိုင် စစ်ပါ
    </span>
  );
}

export function SoundBar() {
  return (
    <span className="flex min-h-16 items-center justify-center gap-3 rounded bg-alert px-4 py-2 text-xl font-bold text-white">
      <Icon name="bell" size={30} className="text-[#ffb27a]" />
      အသံ ပိတ်နေတယ်။ ဒီမှာ တစ်ချက်နှိပ်ပါ
    </span>
  );
}

export const NewTag = () => <span className="rounded-sm bg-ink px-2 font-bold whitespace-nowrap text-white">အသစ်</span>;

function Badge({ label }: { label: string }) {
  return <span className="num digits flex min-h-12 min-w-12 items-center justify-center rounded bg-table px-1.5 text-xl leading-none font-bold">{label}</span>;
}

export function KitchenLine({ name, done }: { name: string; done?: boolean }) {
  return (
    <span className={`flex w-[300px] max-w-full items-center gap-x-3 rounded px-3 py-2.5 shadow-[var(--shadow-card)] ${done ? "bg-ready-light" : "bg-white"}`}>
      <span className={`num w-9 shrink-0 text-center text-2xl font-bold ${done ? "text-ready" : ""}`}>2</span>
      <span className={`min-w-0 flex-1 text-lg leading-[1.7] font-semibold ${done ? "text-ready line-through" : ""}`}>{name}</span>
      <span
        className={`flex min-h-12 min-w-12 items-center justify-center rounded border-2 ${done ? "border-ready bg-ready text-white" : "border-ready/60 bg-white text-ready"}`}
      >
        <Icon name="check" size={24} />
      </span>
    </span>
  );
}

export const AllReady = () => (
  <Btn cls="flex min-h-14 items-center justify-center gap-2 rounded bg-ready px-6 text-lg font-bold whitespace-nowrap text-white" icon="checks" size={22}>
    အကုန်ရပြီ
  </Btn>
);

export function LateHead() {
  return (
    <span className="flex items-center gap-3 rounded bg-late-light px-3 py-2 ring-2 ring-late">
      <Badge label="7" />
      <span className="flex items-center gap-1 font-bold whitespace-nowrap text-late">
        <Icon name="clock" size={17} />
        15 မိနစ်
      </span>
    </span>
  );
}

export function NotReady({ name }: { name: string }) {
  return (
    <span className="flex min-h-12 items-center gap-2 rounded border border-line bg-white pl-2.5 whitespace-nowrap">
      <span className="font-bold">စားပွဲ 3</span>
      <span>
        {`${name} `}
        <span className="num">×2</span>
      </span>
      <Btn cls="flex min-h-12 items-center gap-1 rounded bg-canvas px-3.5 font-semibold text-ink" icon="undo" size={16}>
        မရသေး
      </Btn>
    </span>
  );
}

export function CancelAsk({ name }: { name: string }) {
  return (
    <span className="flex flex-col gap-2 rounded bg-cancel-light p-2.5">
      <span className="flex flex-wrap items-center gap-3 rounded bg-white px-3 py-2 shadow-[var(--shadow-card)]">
        <Icon name="bell" size={26} className="text-cancel" />
        <Badge label="3" />
        <span className="text-lg leading-[1.7] font-bold text-cancel">
          {name} <span className="num">×1</span> ဖျက်ချင်တယ်တဲ့
        </span>
      </span>
      <CancelAnswer />
    </span>
  );
}

export function CancelAnswer() {
  return (
    <span className="flex flex-wrap gap-2">
      <Btn cls="flex min-h-14 items-center gap-2 rounded border-2 border-line2 bg-white px-4 font-semibold whitespace-nowrap" icon="pot">
        လုပ်ပြီးသား၊ မဖျက်နဲ့
      </Btn>
      <Btn cls="flex min-h-14 items-center gap-2 rounded bg-cancel px-5 text-lg font-bold whitespace-nowrap text-white" icon="check" size={22}>
        ဖျက်မယ်
      </Btn>
    </span>
  );
}

export function SoldOutRow({ have, out }: { have: string; out: string }) {
  const chip = (on: boolean) =>
    `flex min-h-12 min-w-44 items-center justify-between gap-1.5 rounded border-2 px-3 text-lg font-semibold whitespace-nowrap ${on ? "border-ink bg-ink text-white" : "border-line2 bg-white"}`;
  return (
    <span className="flex flex-wrap gap-2">
      <Plain icon="ban">ကုန်တာ မှတ်မယ်</Plain>
      <span className={chip(false)}>
        <span>{have}</span>
        <span className="text-[15px]">ရှိတယ်</span>
      </span>
      <span className={chip(true)}>
        <span className="line-through">{out}</span>
        <span className="flex items-center gap-1 text-[15px]">
          <Icon name="ban" size={16} />
          ကုန်ပြီ
        </span>
      </span>
    </span>
  );
}

export function BillWaiting() {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="flex items-center gap-1.5 text-[15px] font-bold whitespace-nowrap">
        <Icon name="receipt" size={18} />
        ငွေရှင်းဖို့ စောင့်နေတယ်
      </span>
      <span className="flex min-h-12 items-center gap-2 rounded bg-ink px-3 text-white">
        <span className="num digits flex min-h-9 min-w-8 items-center justify-center rounded bg-table px-1.5 text-lg leading-none font-bold text-ink">4</span>
        <span className="num text-[15px] font-semibold whitespace-nowrap">3 မိနစ်</span>
        <span className="num text-[15px] font-bold whitespace-nowrap">8,500</span>
      </span>
    </span>
  );
}

export const PayBtn = () => (
  <Btn cls="flex min-h-12 items-center justify-center gap-2 rounded border-2 border-ink px-6 font-bold whitespace-nowrap" icon="cash" size={22}>
    ငွေရှင်းမယ်
  </Btn>
);

export function Methods() {
  const m = "flex min-h-16 min-w-[150px] items-center justify-center gap-2 rounded border-2 px-3 py-2 text-lg font-bold";
  return (
    <span className="flex flex-wrap gap-2">
      <Btn cls={`${m} border-ink bg-ink text-white`} icon="cash" size={22}>
        ငွေသား
      </Btn>
      <Btn cls={`${m} border-line2 bg-white text-ink`} icon="phone" size={22}>
        KBZPay
      </Btn>
    </span>
  );
}

export function CashGiven() {
  const n = "num flex min-h-12 items-center rounded border-2 px-4 text-lg font-bold whitespace-nowrap";
  return (
    <span className="flex flex-col gap-2 rounded border border-line bg-canvas p-3">
      <span className="flex flex-wrap gap-2">
        <span className={`${n} border-line2 bg-white`}>အကွက်တိ</span>
        <span className={`${n} border-ink bg-ink text-white`}>10,000</span>
      </span>
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 rounded bg-white px-4 py-2">
        <span className="text-lg font-semibold">ပြန်အမ်းရမယ်</span>
        <b className="num text-2xl">1,500 ကျပ်</b>
      </span>
    </span>
  );
}

export function NotServedBox() {
  return (
    <span className="flex items-start gap-2 rounded bg-alert px-4 py-3 leading-[1.8] font-semibold text-white">
      <Icon name="hourglass" size={22} className="mt-1" />
      မပေးရသေးတာ 1 ခု ကျန်သေးတယ်။ စားပွဲကို အရင်ပေးပါ၊ ဒါမှမဟုတ် ဖျက်ပါ
    </span>
  );
}

export function BillChanged() {
  return (
    <span className="flex flex-wrap items-center gap-3 rounded bg-alert px-4 py-3 text-white">
      <span className="flex items-center gap-2 leading-[1.8] font-semibold">
        <Icon name="alert" size={22} />
        ဘီလ် ပြောင်းသွားပြီ။ ပြန်စစ်ပါ
      </span>
      <span className="flex min-h-12 items-center rounded bg-white px-5 font-bold whitespace-nowrap text-ink">စစ်ပြီးပြီ</span>
    </span>
  );
}

export function Reasons() {
  const r = "flex min-h-12 items-center rounded border-2 px-3 font-semibold";
  return (
    <span className="flex flex-wrap gap-2">
      <span className={`${r} border-ink bg-ink text-white`}>မှားပေးမိတယ်</span>
      <span className={`${r} border-line2 bg-white`}>ဖိတ်ကျသွားတယ်</span>
    </span>
  );
}

export function ForgotBox() {
  return (
    <span className="flex max-w-md flex-col gap-2 rounded border-2 border-late bg-late-light p-3">
      <span className="flex items-center gap-2 font-bold text-late">
        <Icon name="alert" size={22} />
        မနေ့က (ဗုဒ္ဓဟူး 16/12) ကို ပိတ်ဖို့ မေ့သွားတယ်
      </span>
      <span className="flex flex-wrap gap-2">
        <Brand icon="cash">အခု ငွေရေမယ်</Brand>
        <Plain>ကျော်မယ်</Plain>
      </span>
    </span>
  );
}

export function OverShort() {
  return (
    <span className="flex flex-wrap gap-x-4 gap-y-1 rounded border-2 border-ink bg-white px-4 py-2 font-bold">
      <span>ပိုနေတယ်</span>
      <span>လိုနေတယ်</span>
      <span>အကွက်တိ</span>
    </span>
  );
}

export function AdminTabs({ on }: { on: string }) {
  return (
    <span className="flex flex-wrap border-b border-line bg-white">
      {["မီနူး", "မှတ်ချက်ခလုတ်", "ဝန်ထမ်း", "စားပွဲ", "ငွေပေးနည်း", "ဆိုင်"].map((t) => (
        <span key={t} className={`flex min-h-12 items-center px-3 font-semibold whitespace-nowrap ${t === on ? "text-ink shadow-[inset_0_-3px_0_var(--color-ink)]" : "text-mut"}`}>
          {t}
        </span>
      ))}
    </span>
  );
}

export function DayTabs() {
  return (
    <span className="flex gap-2">
      <span className="flex min-h-12 items-center rounded border border-ink bg-ink px-4 font-semibold whitespace-nowrap text-white">ဒီနေ့ အံဆွဲ</span>
      <span className="flex min-h-12 items-center rounded border border-line2 px-4 font-semibold whitespace-nowrap">မှတ်တမ်း</span>
    </span>
  );
}

export function LogBtn() {
  return (
    <span className="flex min-h-14 items-center gap-3 rounded border border-line2 bg-white px-4 py-2 font-semibold">
      <Icon name="note" size={22} />
      ပြင်ထားတာ <span className="num">3</span> ခု
    </span>
  );
}

export function CanClose() {
  return (
    <span className="flex min-h-12 items-center justify-center gap-1.5 rounded border border-ink bg-ink px-3 py-1.5 font-semibold whitespace-nowrap text-white">
      <Icon name="check" size={16} />
      စားပွဲပိတ်ခွင့် ရှိတယ်
    </span>
  );
}

export function UnpaidAsk() {
  return (
    <span className="flex max-w-sm flex-col gap-4 rounded bg-white p-4 shadow-[var(--shadow-card)]">
      <span className="flex items-center gap-3">
        <Icon name="alert" size={26} className="shrink-0 text-alert" />
        <span className="text-lg leading-[1.8] font-bold">
          စားပွဲ <span className="num">2</span> လုံး ငွေမရှင်းရသေးဘူး
        </span>
      </span>
      <span className="grid grid-cols-2 gap-3">
        <span className="flex min-h-12 items-center justify-center rounded border border-line2 px-3 font-semibold whitespace-nowrap">မလုပ်တော့ဘူး</span>
        <span className="flex min-h-12 items-center justify-center rounded bg-brand px-3 font-bold whitespace-nowrap text-white">ဆက်ပိတ်မယ်</span>
      </span>
    </span>
  );
}
