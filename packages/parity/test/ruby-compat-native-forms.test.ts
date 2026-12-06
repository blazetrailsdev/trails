import { describe, expect, it } from "vitest";
import { nativeFormFiles } from "../lib/ruby-compat-native-forms.js";

const LIB = new URL("./fixtures/native-forms/lib/", import.meta.url).pathname;

describe("nativeFormFiles", () => {
  const files = nativeFormFiles(LIB);

  it("reports a form tag that writes no row, on a function or a member", () => {
    expect(files.orphaned.sort()).toEqual([
      "entry (forms.ts)",
      "hidden (forms.ts)",
      "member (forms.ts)",
    ]);
  });

  it("lists an export with no tag", () => {
    expect(files.untagged).toEqual(["untagged (forms.ts)"]);
  });

  it("writes a row for a tagged export", () => {
    expect(JSON.parse(files.candidates)).toEqual({
      tagged: { member: "tagged", native: "a.at(-1)", maxArgs: 1 },
    });
  });
});
