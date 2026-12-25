import { describe, it, expect } from "vitest";
import {
  DEFAULT_REASON,
  NARROW_DEFAULT_REASON,
  claimsPermanenceButNamesOwner,
  receiptDefect,
  suppressedCallsIn,
} from "../../lib/api-compare/missing-rails-call-tags.js";
import { ANY_CLASS, expectationKey, reconcileFileText } from "../../lib/api-compare/build.js";

const block = (...lines: string[]): string =>
  ["/**", ...lines.map((l) => ` * ${l}`), " */"].join("\n");

describe("receiptDefect", () => {
  it.each(["PERMANENT", "PERMANENT.", " PERMANENT \n", "CONVERGEABLE port-first"])(
    "accepts %j",
    (reason) => expect(receiptDefect(reason)).toBeNull(),
  );

  it.each([
    ["", "it states neither PERMANENT nor CONVERGEABLE"],
    ["Rails nests it", "it states neither PERMANENT nor CONVERGEABLE"],
    ["PERMANENT: a Map has no capacity", "PERMANENT is followed by prose"],
    ["PERMANENT port-first", "PERMANENT is followed by prose"],
    ["CONVERGEABLE", "CONVERGEABLE names no story"],
    ["CONVERGEABLE.", "CONVERGEABLE names no story"],
    ["CONVERGEABLE: port-first", "CONVERGEABLE is followed by more than one story id"],
    ["CONVERGEABLE port-first once it lands", "CONVERGEABLE is followed by more than one story id"],
    ["CONVERGEABLE port-first, port-last", "CONVERGEABLE is followed by more than one story id"],
  ])("rejects %j", (reason, defect) => expect(receiptDefect(reason)).toBe(defect));
});

describe("suppressedCallsIn", () => {
  it("returns the tagged calls, sorted and deduplicated", () => {
    const comment = block(
      "Prose.",
      "@missingRailsCall synchronize — PERMANENT",
      "@missingRailsCall reload — PERMANENT",
    );
    expect(suppressedCallsIn(comment)).toEqual(["reload", "synchronize"]);
  });

  it("returns nothing for a comment with no tag", () => {
    expect(suppressedCallsIn(block("Just prose."))).toEqual([]);
  });

  it("throws on a bare tag (the empty-reason contract)", () => {
    expect(() => suppressedCallsIn(block("@missingRailsCall synchronize"))).toThrow(
      /needs a reason/,
    );
  });

  it("throws on a whitespace-only reason", () => {
    expect(() => suppressedCallsIn(block("@missingRailsCall synchronize —   "))).toThrow(
      /needs a reason/,
    );
  });

  it("throws on a call-less tag", () => {
    expect(() => suppressedCallsIn(block("@missingRailsCall"))).toThrow(/needs a call/);
  });

  it("throws on a call-less tag that goes straight to the em-dash", () => {
    expect(() => suppressedCallsIn(block("@missingRailsCall — the caller does it."))).toThrow(
      /needs a call/,
    );
  });

  it("throws on a tag naming several comma-separated calls", () => {
    expect(() =>
      suppressedCallsIn(
        block("@missingRailsCall reloaders, to_run — PERMANENT: neither is ported."),
      ),
    ).toThrow(/needs a call/);
  });

  it("throws on a call-less one-line tag", () => {
    expect(() => suppressedCallsIn("/** @missingRailsCall */")).toThrow(/needs a call/);
  });

  it("names the file:line of a call-less tag", () => {
    const comment = block("Prose.", "@missingRailsCall");
    expect(() => suppressedCallsIn(comment, { fileName: "a/b.ts", startLine: 10 })).toThrow(
      /a\/b\.ts:12/,
    );
  });

  it("names the file:line of a call-less one-line tag", () => {
    const comment = "// lead\n/** @missingRailsCall */";
    expect(() => suppressedCallsIn(comment, { fileName: "a/b.ts", startLine: 10 })).toThrow(
      /a\/b\.ts:11/,
    );
  });

  it("does not treat a prose mention of the tag word as call-less", () => {
    expect(suppressedCallsIn(block("@missingRailsCallSite is a different thing."))).toEqual([]);
  });

  it("names the file:line of the offending tag", () => {
    const comment = block("Prose.", "@missingRailsCall synchronize");
    expect(() => suppressedCallsIn(comment, { fileName: "a/b.ts", startLine: 10 })).toThrow(
      /a\/b\.ts:12/,
    );
  });

  it("reads a deeper-indented Ruby ivar as the reason's prose, not a second tag", () => {
    const comment = [
      "/**",
      " * @missingRailsCall reset — PERMANENT",
      " *   @primary_key instead, so Rails' reset has no counterpart.",
      " */",
    ].join("\n");
    expect(() => suppressedCallsIn(comment)).toThrow(/PERMANENT is followed by prose/);
  });

  it("never mints a suppression from a line-leading prose tag in a reason", () => {
    const comment = block(
      "@missingRailsCall reset — PERMANENT",
      "@primary_key is what the reader memoizes through.",
    );
    expect(suppressedCallsIn(comment)).toEqual(["reset"]);
  });

  it("parses a one-line comment carrying a tag", () => {
    expect(suppressedCallsIn("/** @missingRailsCall first — PERMANENT */")).toEqual(["first"]);
  });

  it("keeps the prose of a one-line comment out of the call set", () => {
    const comment = "  /** Prose. @missingRailsCall first — PERMANENT */";
    expect(suppressedCallsIn(comment)).toEqual(["first"]);
  });

  it("throws on a bare one-line tag (the empty-reason contract)", () => {
    expect(() => suppressedCallsIn("/** @missingRailsCall first */")).toThrow(/needs a reason/);
  });

  it("names the source line of an offending one-line tag", () => {
    const comment = "// lead\n/** @missingRailsCall first */";
    expect(() => suppressedCallsIn(comment, { fileName: "a/b.ts", startLine: 10 })).toThrow(
      /a\/b\.ts:11/,
    );
  });

  it("throws on a reason making no permanence claim", () => {
    expect(() => suppressedCallsIn(block("@missingRailsCall first — the caller ordered."))).toThrow(
      /needs a permanence claim/,
    );
  });

  it("accepts a CONVERGEABLE reason that names its story", () => {
    expect(suppressedCallsIn(block("@missingRailsCall first — CONVERGEABLE port-first"))).toEqual([
      "first",
    ]);
  });

  it("names the file:line and the broken shape of a malformed reason", () => {
    const comment = block("Prose.", "@missingRailsCall first — CONVERGEABLE: pending RFC 0107.");
    expect(() => suppressedCallsIn(comment, { fileName: "a/b.ts", startLine: 10 })).toThrow(
      /is malformed: a\/b\.ts:12 — for `first`, CONVERGEABLE is followed by more than one story id/,
    );
  });

  it("does not treat the seeded placeholder as a justification", () => {
    expect(suppressedCallsIn(block(`@missingRailsCall synchronize — ${DEFAULT_REASON}`))).toEqual(
      [],
    );
  });

  it("does not treat the narrow baseline's seeded placeholder as a justification", () => {
    expect(
      suppressedCallsIn(block(`@missingRailsCall synchronize — ${NARROW_DEFAULT_REASON}`)),
    ).toEqual([]);
  });

  it("treats the placeholder as unjustified even when parity:api:build wrapped it", () => {
    const wrapped = [
      "/**",
      " * @missingRailsCall first — Baseline (RFC 0047): wide call-set flag seeded",
      " *   when the wide ratchet landed; bucket (b) equivalent or (c) noise pending",
      " *   per-cluster burndown review.",
      " */",
    ].join("\n");
    expect(suppressedCallsIn(wrapped)).toEqual([]);
  });
});

describe("parity:api:build over a hand-written one-line tag", () => {
  const expectations = new Map([
    [
      expectationKey(ANY_CLASS, "bar"),
      { rubyNames: ["bar"], tsName: "bar", calls: new Set(["first"]) },
    ],
  ]);
  const reason = "the caller already ordered.";
  const src = [
    "export class Foo {",
    "  /** @missingRailsCall first — the caller already ordered. */",
    "  bar(): void {}",
    "}",
  ].join("\n");

  it("normalizes it to block form, preserving the curated reason", () => {
    const { text } = reconcileFileText("foo.ts", src, expectations, () => reason);
    expect(text).not.toBeNull();
    expect(text!).toContain(
      ["  /**", "   * @missingRailsCall first — the caller already ordered.", "   */"].join("\n"),
    );
  });

  it("makes no further edit on a second run", () => {
    const first = reconcileFileText("foo.ts", src, expectations, () => reason).text!;
    expect(reconcileFileText("foo.ts", first, expectations, () => reason).text).toBeNull();
  });
});

describe("claimsPermanenceButNamesOwner", () => {
  it("flags a PERMANENT reason that hands the deviation to a future owner", () => {
    expect(
      claimsPermanenceButNamesOwner(
        "PERMANENT: connection_pool/reaper.rb spawns a background Thread; trails drives the " +
          "same period from a timer. Tracked with the rest of the threadless pool surface by RFC 0073.",
      ),
    ).toBe(true);
    expect(claimsPermanenceButNamesOwner("PERMANENT: pending burndown review.")).toBe(true);
  });

  it("does not flag an RFC cited as the audit that verified the reason", () => {
    expect(
      claimsPermanenceButNamesOwner(
        "PERMANENT: Per-site verified (RFC 0106 wave 4b): `result.rows.first` is `result.rows[0]` " +
          "on a JS array; `Array#first` is not a ported method name.",
      ),
    ).toBe(false);
  });

  it("does not flag a story cited as the CAUSE of a name-collision false positive", () => {
    expect(
      claimsPermanenceButNamesOwner(
        "PERMANENT: Name-collision false positive (story relation-delegation-rails-named-methods): " +
          "this unrelated call to String#split is flagged by the name-based wide call-set check.",
      ),
    ).toBe(false);
  });

  it("says nothing about a reason that already claims CONVERGEABLE", () => {
    expect(claimsPermanenceButNamesOwner("CONVERGEABLE: tracked by RFC 0059.")).toBe(false);
  });
});
