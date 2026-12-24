import type {} from "@blazetrails/vitest-matchers";
import { expect, it } from "vitest";
import type { Language } from "../../support/pluralization-rule-for.js";

export function anOrdinaryPluralizationRule({ locale, file, rule }: Language): void {
  it("returns a hash", async () => {
    expect(await file.content()).toBeInstanceOf(Object);
  });

  it("has one top level namespace", async () => {
    expect(Object.keys(await file.content()).length).toBe(1);
  });

  it("has its locale tag as a top level namespace", async () => {
    expect(Object.keys(await file.content())[0]).toBe(locale);
  });

  it('has lambda or Proc under the "i18n.plural.rule" namespace', async () => {
    expect(await rule()).toRespondTo("call");
  });
}
