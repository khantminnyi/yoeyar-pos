import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { takeOpenKey } from "./auth";

const key = "k".repeat(43);
let file: string;

beforeEach(() => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yy-"));
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  fs.mkdirSync(path.join(dir, "data"));
  file = path.join(dir, "data", "open-key");
  fs.writeFileSync(file, key);
});
afterEach(() => vi.restoreAllMocks());

it("the desktop key opens once", () => {
  expect(takeOpenKey(key)).toBe(true);
  expect(takeOpenKey(key)).toBe(false);
});

it("a wrong guess doesn't use up the key", () => {
  expect(takeOpenKey("nope")).toBe(false);
  expect(takeOpenKey(key)).toBe(true);
});

it("an old key or an empty one is no good", () => {
  const old = Date.now() / 1000 - 61;
  fs.utimesSync(file, old, old);
  expect(takeOpenKey(key)).toBe(false);
  fs.writeFileSync(file, "");
  expect(takeOpenKey("")).toBe(false);
  expect(takeOpenKey(null)).toBe(false);
});
