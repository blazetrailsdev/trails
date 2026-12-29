import type {} from "@blazetrails/vitest-matchers";
import { expect, it } from "vitest";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import type { Language } from "../../support/pluralization-rule-for.js";

export function oneUpto2OtherFormsLanguage({ rule, pluralKeys }: Language): void {
  it('has "one" and "other" plural keys', async () => {
    expect((await pluralKeys()).length).toBe(2);
    expect(await pluralKeys()).toInclude(Symbol.for("one"), Symbol.for("other"));
  });

  for (const count of [0, 0.5, 1, 1.2, 1.8]) {
    it(`detects that ${rbInspect(count)} in category 'one'`, async () => {
      expect((await rule())(count)).toBe(":one");
    });
  }

  for (const count of [2, 2.1, 5, 11, 21, 22, 37, 40, 900.5, null, "abc"]) {
    it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
      expect((await rule())(count)).toBe(":other");
    });
  }
}
