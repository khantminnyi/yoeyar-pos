"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { Offline } from "@/components/offline";
import { useLive } from "@/lib/live";
import type { AdminView } from "@/lib/admin";
import { BackupCard } from "./backup-card";
import { GuardProvider, useGuard } from "./guard";
import { MenuTab } from "./menu-tab";
import { NotesTab } from "./notes-tab";
import { PayTab } from "./pay-tab";
import { ShopTab } from "./shop-tab";
import { StaffTab } from "./staff-tab";
import { TablesTab } from "./tables-tab";

type Tab = "menu" | "notes" | "staff" | "tables" | "pay" | "shop";
const tabs: [Tab, string][] = [
  ["menu", "မီနူး"],
  ["notes", "မှတ်ချက်ခလုတ်"],
  ["staff", "ဝန်ထမ်း"],
  ["tables", "စားပွဲ"],
  ["pay", "ငွေပေးနည်း"],
  ["shop", "ဆိုင်"],
];

export default function AdminPage() {
  return (
    <GuardProvider>
      <Admin />
    </GuardProvider>
  );
}

function Admin() {
  const { data, online } = useLive<AdminView>("/api/admin");
  const [tab, setTab] = useState<Tab>("menu");
  const guard = useGuard();
  const router = useRouter();

  async function go(k: Tab, button: HTMLElement) {
    if (k === tab || !(await guard.leave())) return;
    setTab(k);
    // the last tabs hang off the side of a phone
    button.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }

  return (
    <main className="flex h-full flex-col">
      <Offline online={online} />
      <header className="flex items-center gap-1 border-b border-line bg-white pr-2 pl-2 sm:gap-3 sm:px-4">
        <Link
          href="/tables"
          onClick={async (e) => {
            e.preventDefault();
            if (await guard.leave()) router.push("/tables");
          }}
          aria-label="စားပွဲတွေ" className="flex min-h-12 shrink-0 items-center gap-1 pr-2 font-semibold whitespace-nowrap text-mut"
        >
          <Icon name="back" size={18} />
          <span className="hidden sm:inline">စားပွဲတွေ</span>
        </Link>
        <nav className="flex min-w-0 flex-1 overflow-x-auto">
          {tabs.map(([k, label]) => (
            <button
              key={k}
              onClick={(e) => go(k, e.currentTarget)}
              className={`min-h-12 shrink-0 px-3 font-semibold whitespace-nowrap sm:px-4 ${
                tab === k ? "text-ink shadow-[inset_0_-3px_0_var(--color-ink)]" : "text-mut"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>
      {data && tab === "menu" && <MenuTab data={data} />}
      {data && tab === "notes" && <NotesTab data={data} />}
      {data && tab === "staff" && <StaffTab data={data} />}
      {data && tab === "tables" && <TablesTab data={data} />}
      {data && tab === "pay" && <PayTab data={data} />}
      {tab === "shop" && (
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="mx-auto max-w-xl space-y-6">
            <ShopTab />
            <BackupCard />
          </div>
        </div>
      )}
    </main>
  );
}
