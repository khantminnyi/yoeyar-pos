import { me, shopDb } from "@/lib/auth";
import { changed } from "@/lib/bus";
import * as admin from "@/lib/admin";
import { ShopError, type Station } from "@/lib/shop";

type Act =
  | { type: "category"; id?: number; name: string; station: Station }
  | { type: "deleteCategory"; id: number }
  | { type: "item"; item: admin.EditItem }
  | { type: "moveItem"; id: number; dir: -1 | 1 }
  | { type: "addNote"; station: Station; text: string }
  | { type: "deleteNote"; id: number }
  | { type: "staff"; staff: admin.EditStaff }
  | { type: "addTable" }
  | { type: "removeTable" };

async function owner() {
  const who = await me();
  return who?.role === "owner" ? who : null;
}

export async function GET() {
  if (!(await owner())) return Response.json({ error: "not_allowed" }, { status: 403 });
  return Response.json(admin.view(shopDb()));
}

export async function POST(req: Request) {
  if (!(await owner())) return Response.json({ error: "not_allowed" }, { status: 403 });
  const a = (await req.json()) as Act;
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
        out = { item: admin.view(d).items.find((i) => i.id === id) };
        break;
      }
      case "moveItem":
        admin.moveItem(d, a.id, a.dir);
        break;
      case "addNote":
        admin.addNote(d, a.station, a.text);
        break;
      case "deleteNote":
        admin.deleteNote(d, a.id);
        break;
      case "staff":
        out = { id: admin.saveStaff(d, a.staff) };
        break;
      case "addTable":
        admin.addTable(d);
        break;
      case "removeTable":
        admin.removeTable(d);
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
