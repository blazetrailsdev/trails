import type {} from "@blazetrails/vitest-matchers";
import { expect, it } from "vitest";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import type { Language } from "../../support/pluralization-rule-for.js";

export function romanianLanguage({ rule, pluralKeys }: Language): void {
  it('has "one", "few", and "other" plural keys', async () => {
    expect((await pluralKeys()).length).toBe(3);
    expect(await pluralKeys()).toInclude(Symbol.for("one"), Symbol.for("few"), Symbol.for("other"));
  });

  it("detects that 1 in category 'one'", async () => {
    expect((await rule())(1)).toBe(":one");
  });

  for (const count of [0, 2, 3, 5, 8, 9, 10, 11, 15, 19, 101, 106, 112, 117, 119, 201]) {
    it(`detects that ${rbInspect(count)} in category 'few'`, async () => {
      expect((await rule())(count)).toBe(":few");
    });
  }

  for (const count of [0.4, 1.7, 20, 21, 23, 34, 45, 66, 89, 100, 120, 138, null, "abc"]) {
    it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
      expect((await rule())(count)).toBe(":other");
    });
  }
}
