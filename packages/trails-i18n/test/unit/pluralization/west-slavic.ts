import type {} from "@blazetrails/vitest-matchers";
import { expect, it } from "vitest";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import type { Language } from "../../support/pluralization-rule-for.js";

export function westSlavic({ rule, pluralKeys }: Language): void {
  it('has "one", "few" and "other" plural keys', async () => {
    expect((await pluralKeys()).length).toBe(3);
    expect(await pluralKeys()).toInclude(Symbol.for("one"), Symbol.for("few"), Symbol.for("other"));
  });

  it("detects that 1 in category 'one'", async () => {
    expect((await rule())(1)).toBe(":one");
  });

  for (const count of [2, 3, 4]) {
    it(`detects that ${rbInspect(count)} in category 'few'`, async () => {
      expect((await rule())(count)).toBe(":few");
    });
  }

  for (const count of [0, 0.5, 1.7, 2.1, 5, 7.8, 10, 875, null, "abc"]) {
    it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
      expect((await rule())(count)).toBe(":other");
    });
  }
}
