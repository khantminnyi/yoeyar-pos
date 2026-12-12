import { shopDb } from "@/lib/auth";
import { PinPad } from "./pin-pad";

// staff list comes from the db, never bake it in at build time
export const dynamic = "force-dynamic";

export default function Login() {
  const staff = shopDb()
    .prepare("select id, name, role from staff where active = 1 order by case role when 'waiter' then 0 when 'food' then 1 when 'drink' then 2 when 'cashier' then 3 else 4 end, name")
    .all() as { id: number; name: string; role: string }[];
  // sqlite rows have no prototype and react won't send those to the client
  return <PinPad staff={staff.map((s) => ({ id: s.id, name: s.name, role: s.role }))} />;
}
