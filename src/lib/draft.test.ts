import { describe, it, expect } from "vitest";
import { addLine, DRAFT_MAX_AGE, draftOut, itemOut, matchOptions, parseSaved, repeatInto, setQty, stringifySaved, sweepDrafts, type Draft } from "./draft";
import type { Line, MenuItem } from "./views";

let n = 0;
const mkId = () => `id${++n}`;

function item(over: Partial<MenuItem> = {}): MenuItem {
  return {
    id: 1,
    categoryId: 1,
    name: "လက်ဖက်ရည်",
    price: 1500,
    parcelExtra: 0,
    popular: true,
    soldOut: false,
    slow: 0,
    station: "drink",
    counter: "drink",
    pieces: 0,
    groups: [
      {
        id: 10,
        name: "ချိုမှု",
        multi: false,
        options: [
          { id: 100, name: "ပုံမှန်", price: 0, isDefault: true, soldOut: false },
          { id: 101, name: "ချိုချိုလေး", price: 0, isDefault: false, soldOut: false },
        ],
      },
      { id: 11, name: "ထပ်ထည့်", multi: true, options: [{ id: 110, name: "ဘီစကွတ်", price: 500, isDefault: false, soldOut: false }] },
    ],
    ...over,
  };
}

function sent(over: Partial<Line> = {}): Line {
  return {
    id: "l1",
    round: 1,
    itemId: 1,
    name: "လက်ဖက်ရည်",
    station: "drink",
    pieces: 0,
    unused: 0,
    servedAt: null,
    qty: 2,
    pendingCancel: 0,
  changing: false,
    cancelId: null,
    unitPrice: 1500,
    options: [{ group: "ချိုမှု", name: "ချိုချိုလေး", price: 0, isDefault: false }],
    note: null,
    parcel: false,
    status: "served",
    createdAt: 0,
    readyAt: null,
    waiterName: null,
    ...over,
  };
}

const kind = { itemId: 1, optionIds: [100], note: "", parcel: false };

describe("addLine", () => {
  it("merges the same kind and gives it a fresh id", () => {
    const first = addLine([], { ...kind, qty: 1 }, mkId);
    const next = addLine(first, { ...kind, qty: 2 }, mkId);
    expect(next).toHaveLength(1);
    expect(next[0].qty).toBe(3);
    expect(next[0].id).not.toBe(first[0].id);
  });

  it("keeps different notes apart and ignores option order", () => {
    const a = addLine([], { ...kind, optionIds: [100, 110], qty: 1 }, mkId);
    const b = addLine(a, { ...kind, optionIds: [110, 100], qty: 1 }, mkId);
    expect(b).toHaveLength(1);
    expect(addLine(b, { ...kind, optionIds: [110, 100], note: "ပူပူ", qty: 1 }, mkId)).toHaveLength(2);
  });

  it("stops at 99", () => {
    const a = addLine([], { ...kind, qty: 98 }, mkId);
    expect(addLine(a, { ...kind, qty: 5 }, mkId)[0].qty).toBe(99);
  });

  it("does not touch a line that is mid send", () => {
    const a = addLine([], { ...kind, qty: 1 }, mkId);
    const b = addLine(a, { ...kind, qty: 1 }, mkId, undefined, new Set([a[0].id]));
    expect(b).toHaveLength(2);
    expect(b[0]).toEqual(a[0]);
  });

  it("an edit stays where it was", () => {
    let d = addLine([], { ...kind, qty: 1 }, mkId);
    d = addLine(d, { ...kind, itemId: 2, qty: 1 }, mkId);
    d = addLine(d, { ...kind, itemId: 3, qty: 1 }, mkId);
    const edited = addLine(d, { ...kind, itemId: 2, note: "ပူပူ", qty: 4 }, mkId, d[1].id);
    expect(edited.map((x) => x.itemId)).toEqual([1, 2, 3]);
    expect(edited[1].qty).toBe(4);
  });

  it("an edit that becomes another line folds into it", () => {
    let d = addLine([], { ...kind, qty: 1 }, mkId);
    d = addLine(d, { ...kind, note: "ပူပူ", qty: 2 }, mkId);
    const edited = addLine(d, { ...kind, qty: 1 }, mkId, d[1].id);
    expect(edited).toHaveLength(1);
    expect(edited[0].qty).toBe(2);
  });
});

describe("setQty", () => {
  it("removes at zero and clamps", () => {
    const d = addLine([], { ...kind, qty: 3 }, mkId);
    expect(setQty(d, d[0].id, 0, mkId)).toEqual([]);
    expect(setQty(d, d[0].id, 500, mkId)[0].qty).toBe(99);
    expect(setQty(d, "nope", 5, mkId)).toEqual(d);
  });
});

describe("matchOptions", () => {
  it("finds options by group and name", () => {
    const m = matchOptions(item(), [{ group: "ချိုမှု", name: "ချိုချိုလေး" }]);
    expect(m).toEqual({ ids: [101], lost: [], ok: true });
  });

  it("reports a renamed option and leaves the question open", () => {
    const m = matchOptions(item(), [{ group: "ချိုမှု", name: "အချိုလေး" }]);
    expect(m.ok).toBe(false);
    expect(m.lost).toEqual(["အချိုလေး"]);
    expect(m.ids).toEqual([]);
  });

  it("treats a sold out option as lost", () => {
    const it = item();
    it.groups[0].options[1].soldOut = true;
    const m = matchOptions(it, [{ group: "ချိုမှု", name: "ချိုချိုလေး" }]);
    expect(m.ok).toBe(false);
    expect(m.lost).toEqual(["ချိုချိုလေး"]);
  });

  it("asks when a new pick-one question was added since", () => {
    const m = matchOptions(item(), []);
    expect(m.lost).toEqual([]);
    expect(m.ok).toBe(false);
  });

  it("is fine without a pick-one question", () => {
    const it = item({ groups: [] });
    expect(matchOptions(it, [])).toEqual({ ids: [], lost: [], ok: true });
  });
});

describe("sold out", () => {
  it("itemOut covers a whole pick-one group being gone", () => {
    const it = item();
    expect(itemOut(it)).toBe(false);
    it.groups[0].options.forEach((o) => (o.soldOut = true));
    expect(itemOut(it)).toBe(true);
  });

  it("draftOut sees a picked option that ran out", () => {
    const it = item();
    it.groups[0].options[1].soldOut = true;
    expect(draftOut({ ...kind, optionIds: [101] }, it)).toBe(true);
    expect(draftOut({ ...kind, optionIds: [100] }, it)).toBe(false);
  });
});

describe("repeatInto", () => {
  const items = new Map([[1, item()]]);

  it("copies the lines into the draft and counts them", () => {
    const r = repeatInto([], [sent(), sent({ id: "l2", qty: 1, options: [{ group: "ချိုမှု", name: "ပုံမှန်", price: 0, isDefault: true }] })], items, mkId);
    expect(r.added).toBe(3);
    expect(r.skipped).toEqual([]);
    expect(r.draft.map((d) => [d.optionIds, d.qty])).toEqual([[[101], 2], [[100], 1]]);
  });

  it("skips cancelled lines and takes off what is waiting to be cancelled", () => {
    const r = repeatInto([], [sent({ status: "cancelled", qty: 0 }), sent({ id: "l2", qty: 3, pendingCancel: 1 })], items, mkId);
    expect(r.draft).toHaveLength(1);
    expect(r.draft[0].qty).toBe(2);
  });

  it("skips and names sold out, removed and changed lines", () => {
    const gone = item({ id: 2, name: "ကော်ဖီ", soldOut: true });
    const m = new Map([
      [1, item()],
      [2, gone],
    ]);
    const r = repeatInto(
      [],
      [sent({ id: "a", itemId: 2, name: "ကော်ဖီ" }), sent({ id: "b", itemId: 9, name: "ပေါင်မုန့်" }), sent({ id: "c", options: [{ group: "ချိုမှု", name: "အချိုလေး", price: 0, isDefault: false }] })],
      m,
      mkId,
    );
    expect(r.draft).toEqual([]);
    expect(r.skipped).toEqual(["ကော်ဖီ", "ပေါင်မုန့်", "လက်ဖက်ရည် (အချိုလေး)"]);
  });

  it("adds onto lines already in the draft", () => {
    const start: Draft[] = [{ id: "x", itemId: 1, qty: 1, optionIds: [101], note: "", parcel: false }];
    const r = repeatInto(start, [sent()], items, mkId);
    expect(r.draft).toHaveLength(1);
    expect(r.draft[0].qty).toBe(3);
  });
});

describe("saved drafts", () => {
  const line: Draft = { id: "a", itemId: 1, qty: 2, optionIds: [100], note: "", parcel: false };

  it("reads the old bare array and fills in parcel", () => {
    const s = parseSaved(JSON.stringify([{ id: "a", itemId: 1, qty: 2, optionIds: [100], note: "" }]));
    expect(s.at).toBeNull();
    expect(s.lines[0].parcel).toBe(false);
  });

  it("round trips and drops junk lines", () => {
    const raw = JSON.stringify({ at: 5, lines: [line, { id: 3 }, null, { ...line, qty: 0 }] });
    expect(parseSaved(raw)).toEqual({ at: 5, lines: [line] });
    expect(parseSaved(stringifySaved([line], 7))).toEqual({ at: 7, lines: [line] });
  });

  it("throws on text that is not json", () => {
    expect(() => parseSaved("{oops")).toThrow();
    expect(parseSaved(null)).toEqual({ at: null, lines: [] });
  });
});

describe("sweepDrafts", () => {
  function fake(init: Record<string, string>): Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem"> {
    const m = new Map(Object.entries(init));
    return {
      get length() {
        return m.size;
      },
      key: (i) => [...m.keys()][i] ?? null,
      getItem: (k) => m.get(k) ?? null,
      setItem: (k, v) => void m.set(k, v),
      removeItem: (k) => void m.delete(k),
    };
  }
  const line: Draft = { id: "a", itemId: 1, qty: 1, optionIds: [], note: "", parcel: false };
  const now = 10 * DRAFT_MAX_AGE;

  it("removes old, empty and broken drafts and leaves the rest", () => {
    const s = fake({
      "draft:3:1": stringifySaved([line], now - DRAFT_MAX_AGE - 1),
      "draft:3:2": stringifySaved([line], now - 1000),
      "draft:3:3": stringifySaved([], now),
      "draft:3:4": "{oops",
      other: "keep",
    });
    expect(sweepDrafts(s, now).sort()).toEqual(["draft:3:1", "draft:3:3", "draft:3:4"]);
    expect(s.getItem("draft:3:2")).not.toBeNull();
    expect(s.getItem("other")).toBe("keep");
  });

  it("stamps a draft that has no time yet instead of deleting it", () => {
    const s = fake({ "draft:3:9": JSON.stringify([line]) });
    expect(sweepDrafts(s, now)).toEqual([]);
    expect(parseSaved(s.getItem("draft:3:9")).at).toBe(now);
  });
});
