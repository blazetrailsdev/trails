import { describe, expect, it } from "vitest";

import { ArgumentError } from "../lib/argument-error.js";
import { FloatDomainError } from "../lib/float-domain-error.js";
import { KeyError } from "../lib/key-error.js";
import { Rational } from "../lib/rational.js";
import { Hash } from "../lib/hash.js";
import { format, sprintf } from "../lib/kernel-format.js";
import { TypeError } from "../lib/type-error.js";

const CASES: [args: [string, ...unknown[]], expected: string][] = [
  [["%04d", -999], "-999"],
  [["%04d", 1], "0001"],
  [["%d", 3.7], "3"],
  [["%d", -3.7], "-3"],
  [["%d", "010"], "8"],
  [["%d", "0x1f"], "31"],
  [["%5d", 42], "   42"],
  [["%-5d", 42], "42   "],
  [["%05d", -42], "-0042"],
  [["%+d", 42], "+42"],
  [["% d", 42], " 42"],
  [["%x", 255], "ff"],
  [["%X", 255], "FF"],
  [["%#x", 255], "0xff"],
  [["%#08x", 255], "0x0000ff"],
  [["%#o", 8], "010"],
  [["%#.0o", 0], "0"],
  [["%.0o", 0], ""],
  [["%o", -1], "..7"],
  [["%x", -1], "..f"],
  [["%x", -256], "..f00"],
  [["%b", -5], "..1011"],
  [["%#b", 5], "0b101"],
  [["%08.4x", -1], "    ..ff"],
  [["%.4x", -1], "..ff"],
  [["%-8x", 255], "ff      "],
  [["%b", 10], "1010"],
  [["%B", 10], "1010"],
  [["%#B", 10], "0B1010"],
  [["%u", -1], "-1"],
  [["%s", "hi"], "hi"],
  [["%5s", "hi"], "   hi"],
  [["%-5s", "hi"], "hi   "],
  [["%.1s", "hi"], "h"],
  [["%p", "hi"], '"hi"'],
  [["%p", null], "nil"],
  [["%s", null], ""],
  [["%c", 65], "A"],
  [["%c", "abc"], "a"],
  [["%3c", "a"], "  a"],
  [["%-3c", "a"], "a  "],
  [["%f", 1.5], "1.500000"],
  [["%.0f", 2.5], "2"],
  [["%.0f", 3.5], "4"],
  [["%.0f", 0.5], "0"],
  [["%.2f", 1.005], "1.00"],
  [["%.10f", 0.1], "0.1000000000"],
  [["%f", 1e20], "100000000000000000000.000000"],
  [["%.0f", 1e21], "1000000000000000000000"],
  [["%f", -0.0], "-0.000000"],
  [["%08.2f", -1.5], "-0001.50"],
  [["%-8.2f", 1.5], "1.50    "],
  [["%+.2f", 1.5], "+1.50"],
  [["%#.0f", 1.25], "1."],
  [["%#.0f", 1], "1"],
  [["%.20f", new Rational(1n, 3n)], "0.33333333333333333333"],
  [["%.2f", 10n ** 30n], "1000000000000000000000000000000.00"],
  [["%.0f", new Rational(5n, 2n)], "3"],
  [["%.0f", 2.5], "2"],
  [["%.0f", new Rational(-1n, 2n)], "-1"],
  [["%08.3f", new Rational(-1n, 3n)], "-000.333"],
  [["%-10.2f|", new Rational(22n, 7n)], "3.14      |"],
  [["%s", 1.5], "1.5"],
  [["%s", new Number(1.0)], "1.0"],
  [["%p", new Number(1.0)], "1.0"],
  [["%f", new Number(1.0)], "1.000000"],
  [["%s", 0.00001], "1.0e-05"],
  [["%p", -0.0001], "-0.0001"],
  [["%s", new Number(-0)], "-0.0"],
  [["%s", -0], "0"],
  [["%p", 1.5e300], "1.5e+300"],
  [["%e", 1234.5678], "1.234568e+03"],
  [["%.2e", 0.0001234], "1.23e-04"],
  [["%e", 0.0], "0.000000e+00"],
  [["%.0e", 9.99], "1e+01"],
  [["%#.0e", 1.0], "1.e+00"],
  [["%g", 9.99], "9.99"],
  [["%.1g", 9.99], "1e+01"],
  [["%g", 0.0001], "0.0001"],
  [["%g", 0.00001], "1e-05"],
  [["%#.1g", 1.0], "1."],
  [["%g", 123456789.0], "1.23457e+08"],
  [["%.3g", 1234.0], "1.23e+03"],
  [["%G", 0.0000123], "1.23E-05"],
  [["%f", Infinity], "Inf"],
  [["%f", -Infinity], "-Inf"],
  [["%f", NaN], "NaN"],
  [["%+f", Infinity], "+Inf"],
  [["%10f", Infinity], "       Inf"],
  [["%010f", Infinity], "       Inf"],
  [["%-10f", Infinity], "Inf       "],
  [["%a", 1.0], "0x1p+0"],
  [["%a", 0.5], "0x1p-1"],
  [["%a", 255.5], "0x1.ffp+7"],
  [["%a", 0.0], "0x0p+0"],
  [["%.2a", 1.7], "0x1.b3p+0"],
  [["%s and %s", "a", "b"], "a and b"],
  [["%2$s %1$s", "a", "b"], "b a"],
  [["%*d", 5, 42], "   42"],
  [["%*d", -5, 42], "42   "],
  [["%.*f", 2, 1.2345], "1.23"],
  [["%%"], "%"],
  [["100%%"], "100%"],
  [["%d%%", 5], "5%"],
  [["%<foo>d", { ":foo": 7 }], "7"],
  [["%{foo}", { ":foo": 7 }], "7"],
  [["%<foo>05.1f", { ":foo": 1.26 }], "001.3"],
  [["%d", 12345678901234567890n], "12345678901234567890"],
  [["%x", 12345678901234567890n], "ab54a98ceb1f0ad2"],
  [["%s", [1, 2]], "[1, 2]"],
  [["%s", { ":a": 1 }], "{:a=>1}"],
  [["%p", ":sym"], ":sym"],
  [["%a", 0.0], "0x0p+0"],
  [["%.0a", 1.7], "0x1p+1"],
  [["%x", -0.5], "0"],
  [["%5.3s", "hello"], "  hel"],
  [["%-5.3s", "hello"], "hel  "],
  [["%.3s", "日本語です"], "日本語"],
  [["%5s", "日本"], "   日本"],
  [["%c", 128169], "💩"],
  [["%.2f", 1e-10], "0.00"],
  [["%.20f", 0.1], "0.10000000000000000555"],
  [["%030.10e", 123.456], "000000000000001.2345600000e+02"],
  [["%+.3e", -0.0001], "-1.000e-04"],
  [["%g", 1.0], "1"],
  [["%g", 100000.0], "100000"],
  [["%g", 1000000.0], "1e+06"],
  [["%#g", 1.0], "1.00000"],
  [["%.0g", 123.0], "1e+02"],
  [["%f", 0.0], "0.000000"],
  [["%.1f", 0.05], "0.1"],
  [["%.1f", 0.25], "0.2"],
  [["%.1f", 0.35], "0.4"],
  [["%x", 0], "0"],
  [["%#x", 0], "0"],
  [["%.0d", 0], ""],
  [["%5.0d", 0], "     "],
  [["%-+5d", 3], "+3   "],
  [["%c", 65.9], "A"],
  [["a%%b"], "a%b"],
  [["%*.*f", 8, 2, 1.2345], "    1.23"],
  [["%2$05.1f %1$s", "x", 1.26], "001.3 x"],
  [["%<foo>s %<foo>s", { ":foo": 1 }], "1 1"],
  [["%{foo}%{foo}", { ":foo": 1 }], "11"],
  [["%<foo>d", { ":foo": "12" }], "12"],
  [["%s", true], "true"],
  [["%d %d", 1, 2, 3], "1 2"],
  [["%1$s %1$s", "a"], "a a"],
  [["% +d", 1], "+1"],
  [["%+ d", 1], "+1"],
  [["%0-5d", 7], "7    "],
  [["%-05d", 7], "7    "],
  [["%#5.3o", 1], "  001"],
  [["%.0f", 1e-300], "0"],
  [
    ["%.300f", 1e-300],
    "0.000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001",
  ],
  [["%.20e", 1.0], "1.00000000000000000000e+00"],
  [["%.17g", 0.1], "0.10000000000000001"],
  [["%b", 0], "0"],
  [["%#o", 0], "0"],
  [["%<foo>s", { ":foo": null }], ""],
  [["%{foo}", { ":foo": null }], ""],
];

const ERRORS: [args: [string, ...unknown[]], expected: Error][] = [
  [["%s"], new ArgumentError("too few arguments")],
  [["%5%"], new ArgumentError("invalid format character - %")],
  [["%"], new ArgumentError("incomplete format specifier; use %% (double %) instead")],
  [["%d", "1.5"], new ArgumentError('invalid value for Integer(): "1.5"')],
  [["%d", null], new TypeError("can't convert nil into Integer")],
  [["%d", true], new TypeError("can't convert true into Integer")],
  [["%f", "x"], new ArgumentError('invalid value for Float(): "x"')],
  [["%x", -Infinity], new FloatDomainError("-Infinity")],
  [["%1$s %s", "a", "b"], new ArgumentError("unnumbered(1) mixed with numbered")],
  [["%s %1$s", "a", "b"], new ArgumentError("numbered(1) after unnumbered(1)")],
  [["%<foo>s %s", { ":foo": 1 }], new ArgumentError("unnumbered(1) mixed with named")],
  [["%0$s", "a"], new ArgumentError("malformed format string - %$")],
  [["%<bar>s", { ":foo": 1 }], new KeyError("key<bar> not found")],
  [["%{bar}", { ":foo": 1 }], new KeyError("key{bar} not found")],
  [["%<foo", { ":foo": 1 }], new ArgumentError("malformed name - unmatched parenthesis")],
  [["%5.2%"], new ArgumentError("invalid format character - %")],
  [["%q", 1], new ArgumentError("malformed format string - %q")],
  [["%5", 1], new ArgumentError("malformed format string - %*[0-9]")],
  [["%.", 1], new ArgumentError("malformed format string - %*[0-9]")],
  [["%.5", 1], new ArgumentError("malformed format string - %*[0-9]")],
  [["%-", 1], new ArgumentError("invalid format character - %")],
  [["%", 1], new ArgumentError("incomplete format specifier; use %% (double %) instead")],
  [["%c", 1114112], new ArgumentError("invalid character")],
  [["%c", -1], new ArgumentError("invalid character")],
  [["%c", null], new TypeError("no implicit conversion from nil to integer")],
  [["%s%", 1, 2], new ArgumentError("incomplete format specifier; use %% (double %) instead")],
  [["%{foo}", null], new ArgumentError("one hash required")],
  [["%<foo>s", { foo: 1 }], new KeyError("key<foo> not found")],
  [["%é", 1], new ArgumentError("malformed format string")],
];

describe("format", () => {
  it.each(CASES)("format(%s, ...) is %s", (args, expected) => {
    expect(format(...args)).toBe(expected);
  });

  it.each(ERRORS)("format(%s, ...) raises", (args, expected) => {
    expect(() => format(...args)).toThrow(
      expect.objectContaining({ name: expected.name, message: expected.message }),
    );
  });

  it("takes a named key's value from the hash's default when the key is absent", () => {
    const withValue = new Hash<string, unknown>();
    withValue.setDefault(0);
    expect(format("%<x>d", withValue)).toBe("0");

    const withProc = new Hash<string, unknown>();
    withProc.setDefaultProc((_hash, key) => `gen-${String(key).slice(1)}`);
    expect(format("%<x>s", withProc)).toBe("gen-x");
    expect(format("%{x}", withProc)).toBe("gen-x");

    const withFalse = new Hash<string, unknown>();
    withFalse.setDefault(false);
    expect(format("%<x>s", withFalse)).toBe("false");

    expect(() => format("%<x>s", new Hash<string, unknown>())).toThrow(
      expect.objectContaining({ name: "KeyError", message: "key<x> not found" }),
    );
  });

  it("is the same function as sprintf", () => {
    expect(sprintf).toBe(format);
    expect(sprintf("%05.2f", 1.5)).toBe("01.50");
  });
});
