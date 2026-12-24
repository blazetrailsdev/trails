import { expect, it } from "vitest";
import { isPlainObject } from "@blazetrails/activesupport";
import type { Language } from "../../support/transliteration-rule-for.js";

export function anOrdinaryTransliterationRule({ locale, file, rule }: Language): void {
  it("returns a hash", async () => {
    expect(await file.content()).toBeInstanceOf(Object);
  });

  it("has one top level namespace", async () => {
    expect(Object.keys(await file.content()).length).toBe(1);
  });

  it("has its locale tag as a top level namespace", async () => {
    expect(Object.keys(await file.content())[0]).toBe(locale);
  });

  it('has lambda or Proc, or Hash under the "i18n.transliterate.rule" namespace', async () => {
    expect(await rule()).toSatisfy((rule) => typeof rule === "function" || isPlainObject(rule));
  });
}
