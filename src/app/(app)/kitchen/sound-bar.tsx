"use client";

import { Icon } from "@/components/icons";
import { chime, unlockSound } from "@/lib/chime";

// a cook can't see a silent tablet, so when sound is off the whole bar shouts instead. the tap also plays the new order chime as a test
export function SoundBar() {
  return (
    <button
      onClick={() => {
        unlockSound();
        chime("new");
      }}
      className="flex min-h-16 w-full items-center justify-center gap-3 bg-alert px-4 py-2 text-xl font-bold text-white"
    >
      <Icon name="bell" size={30} className="shrink-0 animate-pulse text-[#ffb27a]" />
      <span>အသံ ပိတ်နေတယ်။ ဒီမှာ တစ်ချက်နှိပ်ပါ</span>
    </button>
  );
}
