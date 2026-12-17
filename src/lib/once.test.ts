import { expect, it } from "vitest";
import { once } from "./once";

it("does the work once per key and person, and forgets after a minute", () => {
  let n = 0;
  const work = () => ++n;
  expect(once("a", 1, work, 0)).toBe(1);
  expect(once("a", 1, work, 5000)).toBe(1);
  expect(once("a", 2, work, 5000)).toBe(2);
  expect(once(null, 1, work, 5000)).toBe(3);
  expect(once("a", 1, work, 70_000)).toBe(4);
});

it("a refused try can be tried again", () => {
  expect(() => once("b", 1, () => { throw new Error("no"); }, 80_000)).toThrow("no");
  expect(once("b", 1, () => "ok", 80_000)).toBe("ok");
});
