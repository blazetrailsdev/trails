import { describe, expect, it } from "vitest";
import { isHtmlSafe } from "@blazetrails/activesupport";
import { rbDbl2num } from "@blazetrails/ruby-compat/numeric";
import { numberToCurrency } from "../../lib/helpers/number-helper.js";
import { pluralize } from "../../lib/helpers/text-helper.js";
import { distanceOfTimeInWords } from "../../lib/helpers/date-helper.js";

describe("a whole Float", () => {
  it("is a valid number under raise, and its result is HTML safe", () => {
    const formatted = numberToCurrency(rbDbl2num(1234), { raise: true });
    expect(String(formatted)).toBe("$1,234.00");
    expect(isHtmlSafe(formatted)).toBe(true);
    expect(() => numberToCurrency(rbDbl2num(Infinity), { raise: true })).toThrow();
  });

  it("counts as MRI prints it", () => {
    expect(pluralize(rbDbl2num(1), "person")).toBe("1.0 person");
    expect(pluralize(rbDbl2num(2), "person")).toBe("2.0 people");
  });

  it("is a number of seconds", () => {
    expect(distanceOfTimeInWords(rbDbl2num(3600))).toBe("about 1 hour");
  });
});
