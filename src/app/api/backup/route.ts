import fs from "node:fs";
import path from "node:path";
import { isRemote, me, sameOrigin, shopDb } from "@/lib/auth";
import { backupNow, dirs, listBackups, NAME, problems } from "@/lib/backup";
import { changed } from "@/lib/bus";

async function owner() {
  const who = await me();
  return who?.role === "owner";
}

export async function GET(req: Request) {
  if (!(await owner())) return Response.json({ error: "not_allowed" }, { status: 403 });
  const where = dirs();
  const file = new URL(req.url).searchParams.get("file");
  if (file === null) {
    return Response.json({ files: listBackups(where.local), problems: problems(), hasExtra: !!where.extra });
  }
  // staff pins and every sale are in there, so it never leaves the shop wifi
  if (await isRemote()) return Response.json({ error: "remote" }, { status: 403 });
  if (!NAME.test(file)) return Response.json({ error: "bad_name" }, { status: 400 });
  const full = path.join(where.local, file);
  if (!fs.existsSync(full)) return Response.json({ error: "not_found" }, { status: 404 });
  return new Response(fs.readFileSync(full), {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="${file}"`,
      "cache-control": "no-store",
    },
  });
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "bad_origin" }, { status: 403 });
  if (!(await owner())) return Response.json({ error: "not_allowed" }, { status: 403 });
  try {
    const r = backupNow(shopDb());
    changed();
    return Response.json({ name: r.name, problems: r.problems });
  } catch (e) {
    console.error("backup failed:", e);
    changed();
    return Response.json({ error: "backup_failed" }, { status: 500 });
  }
}
