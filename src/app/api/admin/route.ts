import { isRemote, me, sameOrigin, shopDb } from "@/lib/auth";
import { backupNow } from "@/lib/backup";
import { changed } from "@/lib/bus";
import * as admin from "@/lib/admin";
import { once } from "@/lib/once";
import { ShopError, type Goes, type Station } from "@/lib/shop";

type Act =
  | { type: "category"; id?: number; name: string; station: Goes }
  | { type: "deleteCategory"; id: number }
  | { type: "item"; item: admin.EditItem }
  | { type: "deleteItem"; id: number }
  | { type: "clearMenu" }
  | { type: "moveItem"; id: number; dir: -1 | 1 }
  | { type: "patchItem"; id: number; price?: number; active?: boolean }
  | { type: "moveCategory"; id: number; dir: -1 | 1 }
  | { type: "addGroup"; group: admin.EditGroup; itemIds: number[] }
  | { type: "bulk"; itemIds: number[]; set: admin.Bulk }
  | { type: "addNote"; station: Station; text: string }
  | { type: "deleteNote"; id: number }
  | { type: "staff"; staff: admin.EditStaff }
  | { type: "addTable" }
  | { type: "removeTable" }
  | { type: "setTables"; count: number }
  | { type: "payMethod"; id?: number; name?: string; active?: boolean; cash?: boolean }
  | { type: "movePayMethod"; id: number; dir: -1 | 1 };

async function owner() {
  const who = await me();
  return who?.role === "owner" ? who : null;
}

export async function GET() {
  const who = await owner();
  if (!who) return Response.json({ error: "not_allowed" }, { status: 403 });
  const view = admin.view(shopDb(), who.id);
  // the pins open the shop side, they don't need to travel outside
  if (await isRemote()) for (const s of view.staff) s.pin = "";
  return Response.json(view);
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "bad_origin" }, { status: 403 });
  const who = await owner();
  if (!who) return Response.json({ error: "not_allowed" }, { status: 403 });
  const a = (await req.json().catch(() => null)) as Act | null;
  if (!a || typeof a !== "object" || typeof a.type !== "string") return Response.json({ error: "unknown" }, { status: 400 });
  const d = shopDb();
  try {
    let out: unknown = null;
    switch (a.type) {
      case "category":
        out = { id: admin.saveCategory(d, a) };
        break;
      case "deleteCategory":
        admin.deleteCategory(d, a.id);
        break;
      case "item": {
        // send back what was stored so the form picks up ids for new options
        const id = admin.saveItem(d, a.item);
        out = { item: admin.view(d, who.id).items.find((i) => i.id === id) };
        break;
      }
      case "deleteItem":
        admin.deleteItem(d, a.id);
        break;
      case "clearMenu":
        admin.clearMenu(d, () => backupNow(d));
        break;
      case "moveItem":
        admin.moveItem(d, a.id, a.dir);
        break;
      case "patchItem":
        admin.patchItem(d, a.id, { price: a.price, active: a.active });
        break;
      case "moveCategory":
        admin.moveCategory(d, a.id, a.dir);
        break;
      case "addGroup":
        out = admin.addGroupTo(d, a.group, a.itemIds);
        break;
      case "bulk":
        // a price rise must not land twice when the reply got lost
        out = once(req.headers.get("x-try"), who.id, () => admin.bulkItems(d, a.itemIds, a.set));
        break;
      case "addNote":
        admin.addNote(d, a.station, a.text);
        break;
      case "deleteNote":
        admin.deleteNote(d, a.id);
        break;
      case "staff":
        out = { id: admin.saveStaff(d, a.staff, who.id) };
        break;
      case "addTable":
        admin.addTable(d);
        break;
      case "removeTable":
        admin.removeTable(d);
        break;
      case "setTables":
        admin.setTables(d, a.count);
        break;
      case "payMethod":
        out = { id: admin.savePayMethod(d, { id: a.id, name: a.name, active: a.active, cash: a.cash }) };
        break;
      case "movePayMethod":
        admin.movePayMethod(d, a.id, a.dir);
        break;
      default:
        return Response.json({ error: "unknown" }, { status: 400 });
    }
    changed();
    return Response.json(out ?? { ok: true });
  } catch (e) {
    if (e instanceof ShopError) return Response.json({ error: e.code, extra: e.extra }, { status: 409 });
    throw e;
  }
}
