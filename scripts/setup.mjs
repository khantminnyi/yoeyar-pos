// second half of setup.cmd, runs in C:\yoeyar-pos once node is there.
// the argument is the folder setup.cmd was started from, the usb stick usually

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { address } from "./address.mjs";

const root = path.resolve(import.meta.dirname, "..");
const from = path.resolve(process.argv[2] ?? root);
const tools = path.join(root, "tools");
const node = path.join(tools, "node");
const run = (cmd, args, env = {}) => execFileSync(cmd, args, { cwd: root, stdio: "inherit", env: { ...process.env, CI: "1", NEXT_TELEMETRY_DISABLED: "1", ...env } });

const pnpmVersion = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).packageManager;
const pnpm = path.join(node, "node_modules", "pnpm", "bin", "pnpm.cjs");
if (!fs.existsSync(pnpm)) {
  const packed = path.join(from, "tools", "pnpm.tgz");
  run(process.execPath, [path.join(node, "node_modules", "npm", "bin", "npm-cli.js"), "install", "-g", "--no-audit", "--no-fund", "--prefix", node, fs.existsSync(packed) ? packed : pnpmVersion]);
}

console.log("\n[3/5] installing packages");
const store = path.join(from, "tools", "store.tar");
const offline = fs.existsSync(store);
// windows has its own tar, git for windows brings another one that chokes on C:
if (offline) run(path.join(process.env.SystemRoot, "System32", "tar.exe"), ["-xf", store, "-C", tools]);
run(process.execPath, [pnpm, "install", "--frozen-lockfile", "--store-dir", path.join(tools, "store"), ...(offline ? ["--offline"] : [])]);

console.log("\n[4/5] building, a few minutes on a slow laptop");
run(process.execPath, [pnpm, "build"]);

console.log("\n[5/5] windows settings. press Yes if it asks");
const ps = (script) => execFileSync("powershell.exe", ["-NoProfile", "-Command", script], { cwd: root, stdio: "inherit", env: { ...process.env, YY_ROOT: root } });
if (!process.env.YY_TEST) {
  try {
    // the admin window starts in system32 and without our PORT, so spell both out
    ps(`$p = Start-Process cmd.exe -ArgumentList ('/c ""' + $env:YY_ROOT + '\\scripts\\laptop-admin.cmd" ${Number(process.env.PORT || 3000)}"') -Verb RunAs -Wait -PassThru -ErrorAction Stop; exit $p.ExitCode`);
  } catch {
    console.log("that didn't go through. the shop still opens here, but tablets may be blocked and the laptop may sleep. run setup again and press Yes");
  }
}
ps(`
  $dir = if ($env:YY_STARTUP) { $env:YY_STARTUP } else { [Environment]::GetFolderPath('Startup') }
  $s = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $dir 'yoeyar server.lnk'))
  $s.TargetPath = Join-Path $env:YY_ROOT 'scripts\\start-shop.cmd'
  $s.WorkingDirectory = $env:YY_ROOT
  $s.WindowStyle = 7
  $s.Save()`);

run(process.execPath, ["scripts/open-shop.mjs"]);

const a = address();
console.log("\nDone. The shop is open in the browser, and starts by itself when this laptop is switched on.");
console.log(a ? `On every tablet open  http://${a}:${process.env.PORT || 3000}` : "This laptop isn't on wifi. Connect it, the tablet address shows in the small server window next time it starts.");
