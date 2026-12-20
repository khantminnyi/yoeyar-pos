// makes the folder that goes on the usb stick, with node and every package in it so the
// shop laptop doesn't need internet.
//   node scripts/make-usb.mjs            makes ../yoeyar-usb
//   node scripts/make-usb.mjs E:/yoeyar  straight onto the stick

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.resolve(process.argv[2] ?? path.join(root, "..", "yoeyar-usb"));
const run = (line, cwd = root) => execFileSync(line, { cwd, shell: true, stdio: ["ignore", "ignore", "inherit"] });

// everything but tools gets deleted below, so only ever in a folder this script made
const mark = path.join(out, ".usb");
if (fs.existsSync(out) && fs.readdirSync(out).length && !fs.existsSync(mark)) {
  console.log(`${out} has other things in it, pick a new folder`);
  process.exit(1);
}
const tools = path.join(out, "tools");
fs.mkdirSync(tools, { recursive: true });
fs.writeFileSync(mark, "");
for (const f of fs.readdirSync(out)) if (f !== "tools" && f !== ".usb") fs.rmSync(path.join(out, f), { recursive: true });

// tracked files only, so data/ and .env.local can't end up on the stick
const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
for (const f of files) {
  fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true });
  fs.copyFileSync(path.join(root, f), path.join(out, f));
}
console.log(`${files.length} files`);

const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const version = read("setup.cmd").match(/set NODE=(v[\d.]+)/)[1];
const finish = () => console.log(`\ndone: ${out}\ncopy that folder to the stick, then on the shop laptop double click setup.cmd in it`);

// the slow part only happens again when a package or node changes
const stamp = path.join(tools, "made-from.txt");
const made = crypto.createHash("sha256").update(version + read("pnpm-lock.yaml") + read("package.json")).digest("hex");
if (fs.existsSync(stamp) && fs.readFileSync(stamp, "utf8") === made) {
  finish();
  process.exit(0);
}
fs.rmSync(stamp, { force: true });

const name = `node-${version}-win-x64.zip`;
const get = async (file) => {
  const r = await fetch(`https://nodejs.org/dist/${version}/${file}`);
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
};
const [zip, sums] = await Promise.all([get(name), get("SHASUMS256.txt")]);
const want = sums.toString().split("\n").find((l) => l.endsWith(`  ${name}`))?.split(" ")[0];
if (crypto.createHash("sha256").update(zip).digest("hex") !== want) throw new Error("the node download is damaged, run this again");
fs.writeFileSync(path.join(tools, "node.zip"), zip);
console.log(`node ${version}`);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "yoeyar-usb-"));
try {
  const pnpm = JSON.parse(read("package.json")).packageManager;
  run(`npm pack ${pnpm} --silent`, tmp);
  fs.copyFileSync(path.join(tmp, fs.readdirSync(tmp).find((f) => f.endsWith(".tgz"))), path.join(tools, "pnpm.tgz"));

  // one tar, a usb stick takes forever with thousands of tiny files
  for (const f of ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"]) fs.copyFileSync(path.join(root, f), path.join(tmp, f));
  run(`pnpm fetch --store-dir "${path.join(tmp, "store")}"`, tmp);
  run(`"${process.env.SystemRoot}\\System32\\tar.exe" -cf "${path.join(tools, "store.tar")}" store`, tmp);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
}
fs.writeFileSync(stamp, made);
console.log("packages");
finish();
