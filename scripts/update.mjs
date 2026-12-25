// the desktop icon asks github for a newer version first. if there is one and no table is open,
// it downloads it and runs its setup.cmd, which copies it in, builds and opens the shop again.
// setup.cmd keeps the old version and puts it back if anything goes wrong.
// no internet, github down or a private repo: nothing happens and the shop opens as it is.

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const repo = "khantminnyi/yoeyar-pos";

// the commit this copy came from. setup.mjs writes it, an old copy or one off a usb has none
export const versionFile = (root) => path.join(root, ".version");
// there while an update runs, so a second click doesn't start another one
export const busyFile = (root) => path.join(root, "data", "updating");
// a commit that didn't build here. not tried again, or every click would close the shop for nothing
export const failedFile = (root) => path.join(root, "data", "update-failed");

const read = (file) => {
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch {
    return null;
  }
};

export async function latest() {
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/commits/main`, {
      headers: { accept: "application/vnd.github+json", "user-agent": "yoeyar-shop" },
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return null;
    const sha = (await r.json()).sha;
    return typeof sha === "string" && /^[0-9a-f]{40}$/.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

// github can still answer with the commit before for a minute after a push, and a different
// commit isn't always a newer one. only go forward
async function newer(have, sha) {
  if (!have || !/^[0-9a-f]{40}$/.test(have)) return true;
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/compare/${have}...${sha}`, {
      headers: { accept: "application/vnd.github+json", "user-agent": "yoeyar-shop" },
      signal: AbortSignal.timeout(5000),
    });
    return r.ok && (await r.json()).status === "ahead";
  } catch {
    return false;
  }
}

// a table still eating would lose the shop for the few minutes the build takes.
// can't tell counts as busy
function tablesOpen(root) {
  const file = path.join(root, "data", "shop.db");
  if (!fs.existsSync(file)) return 0;
  try {
    const d = new DatabaseSync(file, { readOnly: true });
    try {
      return d.prepare("select count(*) n from tabs where status = 'open'").get().n;
    } finally {
      d.close();
    }
  } catch (e) {
    console.log(`couldn't look at the tables (${e.message}), not updating now`);
    return 1;
  }
}

const listening = (port) =>
  execFileSync("netstat", ["-ano"], { encoding: "utf8" })
    .split("\n")
    .some((l) => l.includes(`:${port} `) && l.includes("LISTENING"));

// the server window is a cmd running start-shop.cmd. find it from whoever listens on our port.
// only that window: killing just node would have start-shop.cmd start it again in 5 seconds
function stopServer(port) {
  const ps = `
    $c = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $c) { exit 0 }
    $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)"
    $top = $null
    while ($p) {
      if ($p.CommandLine -like '*start-shop.cmd*') { $top = $p }
      $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($p.ParentProcessId)"
    }
    if (-not $top) { exit 3 }
    taskkill /T /F /PID $top.ProcessId | Out-Null`;
  try {
    execFileSync("powershell.exe", ["-NoProfile", "-Command", ps], { stdio: "inherit" });
  } catch {
    return false;
  }
  for (let i = 0; i < 20; i++) {
    if (!listening(port)) return true;
    execFileSync("ping", ["-n", "2", "127.0.0.1"], { stdio: "ignore" });
  }
  return false;
}

// true when the update took over and this window should stop
export async function update(root, port) {
  // a git checkout updates with git, setup.cmd refuses to touch one anyway
  if (process.env.YY_NO_UPDATE || fs.existsSync(path.join(root, ".git"))) return false;
  const busy = busyFile(root);
  if (fs.existsSync(busy)) {
    if (Date.now() - fs.statSync(busy).mtimeMs < 15 * 60_000) {
      console.log("It's updating in the other window. The shop opens by itself when that's done.");
      return true;
    }
    fs.rmSync(busy, { force: true });
  }
  const sha = await latest();
  const have = read(versionFile(root));
  if (!sha || sha === have || sha === read(failedFile(root)) || !(await newer(have, sha))) return false;
  const open = tablesOpen(root);
  if (open > 0) {
    console.log(`There's a newer version. It goes in by itself the next time no table is open (${open} open now).`);
    return false;
  }

  // wx: two clicks at once, only one gets to update
  fs.mkdirSync(path.dirname(busy), { recursive: true });
  try {
    fs.writeFileSync(busy, sha, { flag: "wx" });
  } catch {
    return true;
  }
  let handedOff = false;
  try {
    console.log("Downloading a newer version...");
    const dir = path.join(root, "tools", "update");
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const zip = path.join(dir, "new.zip");
    try {
      const r = await fetch(`https://github.com/${repo}/archive/${sha}.zip`, { signal: AbortSignal.timeout(120_000) });
      if (!r.ok) throw new Error(`github said ${r.status}`);
      fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
      execFileSync(path.join(process.env.SystemRoot, "System32", "tar.exe"), ["-xf", zip, "-C", dir]);
    } catch (e) {
      console.log(`The update didn't download (${e.message}). Opening the shop as it is.`);
      return false;
    }
    const from = fs.readdirSync(dir).map((f) => path.join(dir, f)).find((f) => fs.existsSync(path.join(f, "setup.cmd")));
    if (!from) {
      console.log("The update looks broken. Opening the shop as it is.");
      return false;
    }
    // someone may have sat down while it downloaded
    if (tablesOpen(root) > 0) {
      console.log("A table opened while it downloaded. It goes in next time.");
      return false;
    }
    if (!stopServer(port)) {
      console.log("Couldn't close the server window, not updating now.");
      return false;
    }

    console.log("Updating. The shop is closed for a few minutes, don't switch the laptop off.");
    // a window of its own: setup.cmd copies over the scripts this one is running from
    spawn("cmd.exe", ["/c", "start", "yoeyar update", "cmd.exe", "/c", path.join(from, "setup.cmd")], {
      detached: true,
      stdio: "ignore",
      env: { ...process.env, YY_TO: root, YY_VERSION: sha, YY_AUTO: "1", PORT: String(port) },
    }).unref();
    handedOff = true;
    return true;
  } finally {
    if (!handedOff) fs.rmSync(busy, { force: true });
  }
}
