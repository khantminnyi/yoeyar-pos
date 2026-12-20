import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, expect, it } from "vitest";
import { takeOpenKey } from "./auth";

const key = "k".repeat(43);
let file: string;

beforeEach(() => {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "yy-")), "open-key");
  fs.writeFileSync(file, key);
});

it("the desktop key opens once", () => {
  expect(takeOpenKey(key, file)).toBe(true);
  expect(takeOpenKey(key, file)).toBe(false);
});

it("a wrong guess doesn't use up the key", () => {
  expect(takeOpenKey("nope", file)).toBe(false);
  expect(takeOpenKey(key, file)).toBe(true);
});

it("an old key or an empty one is no good", () => {
  expect(takeOpenKey(key, file, Date.now() + 61_000)).toBe(false);
  fs.writeFileSync(file, "");
  expect(takeOpenKey("", file)).toBe(false);
  expect(takeOpenKey(null, file)).toBe(false);
});
