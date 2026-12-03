import { describe, expect, it } from "vitest";
import { capitalize, swapcase } from "../lib/string/case-mapping.js";
import { succ } from "../lib/string/succ.js";
import { trTrans } from "../lib/string/tr.js";
import { regexpEscape } from "../lib/regexp.js";
import { rbCheckToInt } from "../lib/kernel-integer.js";
import { CR_PRINT, onigIsInCodeRange } from "../lib/onigmo-ctype.js";

describe("compat-fuzz regressions against MRI 3.3.11", () => {
  it("String#succ increments within Onigmo's alnum classes", () => {
    expect(succ("Az")).toBe("Ba");
    expect(succ("ÉZ")).toBe("ÊA");
    expect(succ("zz99")).toBe("aaa00");
  });

  it("swapcase swaps a titlecase digraph", () => {
    expect(swapcase("ǅa", [])).toBe("dŽA");
  });

  it("capitalize keeps a Mkhedruli letter and leaves an unmapped Unicode 16 letter", () => {
    expect(capitalize("ა", [])).toBe("ა");
    expect(capitalize("ƛ", [])).toBe("ƛ");
    expect(capitalize("ı", [])).toBe("I");
  });

  it("CR_Print is Unicode 15.0", () => {
    expect(onigIsInCodeRange(CR_PRINT, 0x41)).toBe(true);
    expect(onigIsInCodeRange(CR_PRINT, 0x85)).toBe(false);
    expect(onigIsInCodeRange(CR_PRINT, 0x1c8a)).toBe(false);
  });

  it("tr on an empty receiver", () => {
    expect(trTrans("", "a", "b", false)).toBe("");
  });

  it("Regexp.escape escapes control whitespace", () => {
    expect(regexpEscape("a\tb\n")).toBe("a\\tb\\n");
  });

  it("rb_check_to_int truncates a Float", () => {
    expect(rbCheckToInt(new Number(2.7))).toBe(2);
    expect(rbCheckToInt(5)).toBe(5);
  });
});
