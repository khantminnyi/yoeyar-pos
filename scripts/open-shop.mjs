// what the desktop icon runs: starts the server if it's off, then opens the browser
// already logged in as the owner.
//   node scripts/open-shop.mjs          start and open
//   node scripts/open-shop.mjs --icon   only put the icon on the desktop

import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { update } from "./update.mjs";

const root = path.resolve(import.meta.dirname, "..");
const port = Number(process.env.PORT || 3000);
const data = path.join(root, "data");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function stop(why) {
  console.log(why);
  process.exit(1);
}

function makeIcon() {
  // asks windows where the desktop is, onedrive likes to move it
  const ps = `
    $file = Join-Path $(if ($env:YY_DESKTOP) { $env:YY_DESKTOP } else { [Environment]::GetFolderPath('Desktop') }) 'Yoe Yar.lnk'
    if (Test-Path -LiteralPath $file) { exit }
    $s = (New-Object -ComObject WScript.Shell).CreateShortcut($file)
    $s.TargetPath = Join-Path $env:YY_ROOT 'scripts\\open-shop.cmd'
    $s.WorkingDirectory = $env:YY_ROOT
    $s.IconLocation = Join-Path $env:YY_ROOT 'public\\shop.ico'
    $s.Save()
    Write-Output "put the icon on the desktop: $file"`;
  try {
    const out = execFileSync("powershell.exe", ["-NoProfile", "-Command", ps], { env: { ...process.env, YY_ROOT: root }, encoding: "utf8" });
    if (out.trim()) console.log(out.trim());
  } catch (e) {
    // the shop can open without it
    console.log(`couldn't make the desktop icon: ${e.message}`);
  }
}

const portOpen = () =>
  new Promise((done) => {
    const s = net.connect(port, "127.0.0.1");
    s.on("connect", () => (s.destroy(), done(true)));
    s.on("error", () => done(false));
  });

// without a key /api/open just sends you to /login, which is enough to know it's our server
async function ours() {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/open`, { redirect: "manual", signal: AbortSignal.timeout(5000) });
    return r.status === 307 && (r.headers.get("location") ?? "").endsWith("/login");
  } catch {
    return false;
  }
}

if (process.platform !== "win32") stop("the desktop icon is windows only, use scripts/start-shop.sh here");
makeIcon();
if (process.argv.includes("--icon")) process.exit(0);

// people click again when nothing happens for a few seconds
fs.mkdirSync(data, { recursive: true });
const lock = path.join(data, "opening");
if (fs.existsSync(lock) && Date.now() - fs.statSync(lock).mtimeMs > 90_000) fs.rmSync(lock);
try {
  fs.writeFileSync(lock, "", { flag: "wx" });
} catch (e) {
  if (e.code !== "EEXIST") throw e;
  console.log("already opening");
  process.exit(0);
}
process.on("exit", () => fs.rmSync(lock, { force: true }));

if (await update(root, port)) {
  console.log("The update window does the rest and opens the shop when it's done.");
  process.exit(0);
}

// a file and not a variable, so a first run that dies halfway still gets the real menu next time
const menuPending = path.join(data, "menu-pending");
if (!fs.existsSync(path.join(data, "shop.db"))) fs.writeFileSync(menuPending, "");
if (await portOpen()) {
  if (!(await ours())) stop(`something else is using port ${port}, or the server is an old version. close it and try again`);
} else {
  console.log("starting the server...");
  spawn("cmd.exe", ["/c", "start", "/min", "scripts\\start-shop.cmd"], { cwd: root, stdio: "ignore", env: { ...process.env, PORT: String(port) } });
  const until = Date.now() + 60_000;
  while (!(await ours())) {
    if (Date.now() > until) stop("the server didn't start in a minute, look in data\\server.log");
    await sleep(500);
  }
}

if (fs.existsSync(menuPending)) {
  // the first page load fills the database with sample food, then the real menu replaces it
  await fetch(`http://127.0.0.1:${port}/login`);
  try {
    execFileSync(process.execPath, ["scripts/menu.mjs", "menu.txt"], { cwd: root, stdio: "inherit" });
    fs.rmSync(menuPending);
  } catch {
    console.log("the real menu didn't go in, the reason is above. what's there now can be changed in the owner screen");
  }
}

const key = crypto.randomBytes(32).toString("base64url");
fs.writeFileSync(path.join(data, "open-key"), key);
const url = `http://localhost:${port}/api/open?key=${key}`;
if (process.env.YY_NO_BROWSER) console.log(url);
else spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], { detached: true, stdio: "ignore" }).unref();
