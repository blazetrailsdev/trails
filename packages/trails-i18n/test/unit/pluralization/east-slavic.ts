import type {} from "@blazetrails/vitest-matchers";
import { expect, it } from "vitest";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import type { Language } from "../../support/pluralization-rule-for.js";

export function eastSlavic({ rule, pluralKeys }: Language): void {
  it('has "one", "few", "many" and "other" plural keys', async () => {
    expect((await pluralKeys()).length).toBe(4);
    expect(await pluralKeys()).toInclude(
      Symbol.for("one"),
      Symbol.for("few"),
      Symbol.for("many"),
      Symbol.for("other"),
    );
  });

  for (const count of [1, 21, 51, 71, 101, 1_031]) {
    it(`detects that ${rbInspect(count)} in category 'one'`, async () => {
      expect((await rule())(count)).toBe(":one");
    });
  }

  for (const count of [2, 3, 4, 22, 23, 24, 92, 93, 94]) {
    it(`detects that ${rbInspect(count)} in category 'few'`, async () => {
      expect((await rule())(count)).toBe(":few");
    });
  }

  for (const count of [0, 5, 8, 10, 11, 18, 20, 25, 27, 30, 35, 38, 40]) {
    it(`detects that ${rbInspect(count)} in category 'many'`, async () => {
      expect((await rule())(count)).toBe(":many");
    });
  }

  for (const count of [1.2, 3.7, 11.5, 20.8, 1_004.3, null, "abc"]) {
    it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
      expect((await rule())(count)).toBe(":other");
    });
  }
}
