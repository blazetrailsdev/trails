import { describe, expect, it } from "vitest";
import { rubyTestFileToTs, tsDeclaredNames } from "./app-compare.js";

describe("app-compare", () => {
  it("maps a Ruby test file to its unit and system test spellings", () => {
    expect(rubyTestFileToTs("test/models/qr_code_link_test.rb")).toEqual([
      "test/models/qr-code-link.test.ts",
      "test/models/qr-code-link.system.test.ts",
    ]);
  });

  it("collects class members, module-object methods and scope names", () => {
    const names = tsDeclaredNames(
      `export class Book { constructor() {} static slugFor() {} get title() { return 1; } }
       export const Accessable = { isEditable() {}, included(base) { base.scope("withEveryoneAccess", () => 1); } };
       export function helper() {}`,
      "book.ts",
    );
    for (const n of [
      "Book",
      "constructor",
      "slugFor",
      "title",
      "isEditable",
      "withEveryoneAccess",
      "helper",
    ]) {
      expect(names.has(n)).toBe(true);
    }
  });
});
