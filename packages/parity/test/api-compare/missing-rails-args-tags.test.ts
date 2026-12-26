import { describe, it, expect } from "vitest";
import {
  suppressedArgCallsIn,
  suppressedArgReasonsIn,
  TAG,
} from "../../lib/api-compare/missing-rails-args-tags.js";

const block = (body: string): string => `/**\n * ${body}\n */`;

describe("suppressedArgCallsIn", () => {
  it("returns the tagged calls", () => {
    expect(suppressedArgCallsIn(block(`${TAG} new — PERMANENT`))).toEqual(["new"]);
  });

  it("returns nothing for an untagged comment", () => {
    expect(suppressedArgCallsIn(block("Just prose."))).toEqual([]);
  });

  it("ignores a call-set tag", () => {
    expect(suppressedArgCallsIn(block("@missingRailsCall new — the caller does it."))).toEqual([]);
  });

  it("rejects a tag with no reason", () => {
    expect(() => suppressedArgCallsIn(block(`${TAG} new`))).toThrow(/needs a reason/);
  });

  it("rejects a tag with no call", () => {
    expect(() => suppressedArgCallsIn(block(TAG))).toThrow(/needs a call/);
  });

  it("rejects a reason making no permanence claim", () => {
    expect(() => suppressedArgCallsIn(block(`${TAG} new — a JS Map takes no capacity.`))).toThrow(
      /needs a permanence claim/,
    );
  });

  it("accepts a CONVERGEABLE claim that names its story", () => {
    expect(suppressedArgCallsIn(block(`${TAG} where — CONVERGEABLE port-scope`))).toEqual([
      "where",
    ]);
  });

  it("rejects a claim followed by prose", () => {
    expect(() => suppressedArgCallsIn(block(`${TAG} new — PERMANENT: no capacity.`))).toThrow(
      /is malformed.*PERMANENT is followed by prose/,
    );
  });
});

describe("suppressedArgReasonsIn", () => {
  it("maps each suppressed call to the reason that justified it", () => {
    expect(suppressedArgReasonsIn(block(`${TAG} new — PERMANENT`))).toEqual({ new: "PERMANENT" });
  });

  it("returns nothing for an untagged comment", () => {
    expect(suppressedArgReasonsIn(block("Just prose."))).toEqual({});
  });
});
