import { readFileSync } from "fs";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { readGuards, titlePattern, unmatched } from "../lib/guards.js";

const ROOT = path.resolve(import.meta.dirname, "../../..");

describe("guards.json", () => {
  it("names tests that exist", () => {
    expect(unmatched(readGuards(), (f) => readFileSync(path.join(ROOT, f), "utf8"))).toEqual([]);
  });

  it("reports a title its file no longer holds", () => {
    expect(unmatched({ "a.test.ts": ["kept", "renamed"] }, () => 'it("kept", ')).toEqual([
      "a.test.ts: renamed",
    ]);
  });

  it("selects titles literally", () => {
    const pattern = new RegExp(titlePattern({ a: ["x.y"], b: ["z (w)", "x.y"] }));
    expect(pattern.test("suite z (w) more")).toBe(true);
    expect(pattern.test("suite xay")).toBe(false);
  });
});
