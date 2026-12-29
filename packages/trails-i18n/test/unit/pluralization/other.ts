import { expect, it } from "vitest";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import type { Language } from "../../support/pluralization-rule-for.js";

export function otherFormLanguage({ rule, pluralKeys }: Language): void {
  it('has "other" plural keys', async () => {
    expect(await pluralKeys()).toEqual([Symbol.for("other")]);
  });

  for (const count of [0, 1, 1.2, 2, 5, 11, 21, 22, 27, 99, 1_000, null, "abc"]) {
    it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
      expect((await rule())(count)).toBe(":other");
    });
  }
}
