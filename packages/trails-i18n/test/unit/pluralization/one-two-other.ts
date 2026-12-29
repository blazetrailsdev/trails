import type {} from "@blazetrails/vitest-matchers";
import { expect, it } from "vitest";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import type { Language } from "../../support/pluralization-rule-for.js";

export function oneTwoOtherFormsLanguage({ rule, pluralKeys }: Language): void {
  it('has "one", "two" and "other" plural keys', async () => {
    expect((await pluralKeys()).length).toBe(3);
    expect(await pluralKeys()).toInclude(Symbol.for("one"), Symbol.for("two"), Symbol.for("other"));
  });

  it("detects that 1 in category 'one'", async () => {
    expect((await rule())(1)).toBe(":one");
  });

  it("detects that 2 in category 'two'", async () => {
    expect((await rule())(2)).toBe(":two");
  });

  for (const count of [0, 0.3, 1.2, 3, 5, 10, 11, 21, 23, 31, 50, 81, 99, 100, null, "abc"]) {
    it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
      expect((await rule())(count)).toBe(":other");
    });
  }
}
