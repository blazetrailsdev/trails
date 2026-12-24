import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { toF } from "@blazetrails/ruby-compat/numeric";
import { describe, expect, it, vi } from "vitest";
import { ActiveSupport } from "@blazetrails/activesupport";
import { fr } from "../lib/rails/ordinals/fr.js";
import { gd } from "../lib/rails/ordinals/gd.js";

type Ordinalized = { number: { nth: { ordinalized(key: unknown, o: object): string } } };

describe("ordinalized", () => {
  it.each([
    ["fr", fr],
    ["gd", gd],
  ])("%s writes a Float and a BigDecimal with their decimal point", (_locale, translations) => {
    vi.spyOn(ActiveSupport.Inflector, "ordinal").mockReturnValue("e");
    const { ordinalized } = (translations as Ordinalized).number.nth;
    expect(ordinalized(":nth", { number: 1 })).toBe("1e");
    expect(ordinalized(":nth", { number: toF(1) })).toBe("1.0e");
    expect(ordinalized(":nth", { number: new BigDecimal("1") })).toBe("1.0e");
  });
});
