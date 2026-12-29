import { describe, expect, it } from "vitest";
import { rbDbl2num } from "@blazetrails/ruby-compat/numeric";
import { NumberHelper } from "../lib/index.js";

describe("a whole Float", () => {
  const float = rbDbl2num(1234);

  it("formats as MRI formats it", () => {
    expect(NumberHelper.numberToCurrency(float)).toBe("$1,234.00");
    expect(NumberHelper.numberToRounded(float)).toBe("1234.000");
    expect(NumberHelper.numberToHuman(float)).toBe("1.23 Thousand");
    expect(NumberHelper.numberToHumanSize(float)).toBe("1.21 KB");
    expect(NumberHelper.numberToPercentage(float)).toBe("1234.000%");
    expect(NumberHelper.numberToDelimited(float)).toBe("1,234.0");
    expect(NumberHelper.numberToPhone(float)).toBe("1234.0");
  });
});
