import { Icon } from "./icons";

export function Offline({ online }: { online: boolean }) {
  if (online) return null;
  return (
    <div className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-alert py-1.5 font-semibold text-white">
      <Icon name="wifiOff" size={18} />
      လိုင်းပြတ်နေတယ်။ ဝိုင်ဖိုင် စစ်ပါ
    </div>
  );
}
