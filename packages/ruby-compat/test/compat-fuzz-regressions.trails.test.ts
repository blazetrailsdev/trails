import { describe, expect, it, vi } from "vitest";
import { stderr } from "../lib/process-adapter.js";
import { capitalize, swapcase } from "../lib/string/case-mapping.js";
import { succ } from "../lib/string/succ.js";
import { trTrans } from "../lib/string/tr.js";
import { regexpEscape } from "../lib/regexp.js";
import { rbCheckToInt } from "../lib/kernel-integer.js";
import { numericMul, numericPow } from "../lib/numeric.js";
import { Complex } from "../lib/complex.js";
import { BigDecimal, toD } from "../lib/big-decimal.js";
import { kernelFloat } from "../lib/kernel-float.js";
import { kernelHash } from "../lib/kernel-hash.js";
import { RFC3986Parser } from "../lib/uri/rfc3986-parser.js";
import { verifyWildcard } from "../lib/openssl.js";
import { NoMethodError } from "../lib/no-method-error.js";
import { rbInspect, rbModName, toSym } from "../lib/object.js";
import { Shellwords } from "../lib/shellwords.js";
import { JSON } from "../lib/json.js";
import { URI } from "../lib/uri.js";
import { Rational } from "../lib/rational.js";
import { CR_PRINT, onigIsInCodeRange } from "../lib/onigmo-ctype.js";
import { Base64 } from "../lib/base64.js";
import { pack, unpack, unpack1 } from "../lib/array.js";
import { rbStrToI } from "../lib/string/convert.js";
import { rbStrByteslice } from "../lib/string/byte-methods.js";
import { stringInspect } from "../lib/string/inspect.js";
import { stringSplit } from "../lib/string/split.js";
import { sliceBang } from "../lib/string/slice.js";
import { rbStrMatchMP } from "../lib/string/sub.js";
import { Struct } from "../lib/struct.js";
import { graphemeClusters } from "../lib/string/each.js";
import { Enumerator } from "../lib/enumerator.js";
import { Hash } from "../lib/hash.js";
import { Range } from "../lib/range.js";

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

  it("Integer#** past BIGLEN_LIMIT is a Float, and a negative exponent a Rational", () => {
    expect(rbInspect(numericPow(2n ** 70n, 2n ** 40n))).toBe("Infinity");
    expect(numericPow(2, -2)).toEqual(new Rational(1n, 4n));
    expect(numericPow(2n ** 64n, 0)).toBe(1);
  });

  it("Numeric#** on a negative base rounds cos and sin as glibc does", () => {
    expect(rbInspect(numericPow(-29, 98.30003790557384))).toBe(
      "(3.3336969667710555e+143+4.589589479096236e+143i)",
    );
    expect(rbInspect(numericPow(-16, -170.79802346415818))).toBe(
      "(-1.7565983354679815e-206-1.2929843831440558e-206i)",
    );
    expect(rbInspect(numericPow(-27, -193.72174725867808))).toBe(
      "(3.3189803307339677e-278+3.967414247843691e-278i)",
    );
  });

  it("Integer 0 * -5 is 0, not -0", () => {
    expect(Object.is(numericMul(0, -5), 0)).toBe(true);
  });

  it("Complex#inspect and #to_s", () => {
    expect(new Complex(new Number(-0.0), NaN).inspect()).toBe("(-0.0+NaN*i)");
    expect(new Complex(1, new Number(-0.0)).toS()).toBe("1-0.0i");
    expect(new Complex(Infinity, -Infinity).inspect()).toBe("(Infinity-Infinity*i)");
  });

  it("BigDecimal#inspect", () => {
    expect(new BigDecimal("1.5").inspect()).toBe("0.15e1");
    expect(new BigDecimal("-0").inspect()).toBe("-0.0");
  });

  it("String#to_d keeps the sign of an unparsed value and raises on a null byte", () => {
    expect(toD("-").inspect()).toBe("-0.0");
    expect(toD("-_1").inspect()).toBe("0.0");
    expect(toD("\u00a01").inspect()).toBe("0.0");
    expect(() => toD("1\0")).toThrow("string contains null byte");
  });

  it("Float() skips ASCII whitespace only, and its messages", () => {
    expect(kernelFloat(" 1 \n")).toBe(1);
    expect(() => kernelFloat("\u00a01")).toThrow('invalid value for Float(): "\\xC2\\xA01"');
    expect(() => kernelFloat("1\0")).toThrow("string for Float contains null byte");
  });

  it("Hash() and URI messages", () => {
    expect(() => kernelHash(1)).toThrow("can't convert Integer into Hash");
    expect(() => new RFC3986Parser().parse("http://é")).toThrow(
      'URI must be ascii only "http://\\u00E9"',
    );
  });

  it("tr_s with a negated set leaves a character above 255", () => {
    expect(trTrans("\u0100ab", "^a", "x", true)).toBe("Āax");
  });

  it("Symbol#inspect escapes a control character", () => {
    expect(rbInspect(toSym("\x01"))).toBe(':"\\x01"');
  });

  it("Symbol#inspect leaves U+0085 unquoted", () => {
    expect(rbInspect(toSym("ݐⶇN\u0085嘯ጭ"))).toBe(":ݐⶇN\u0085嘯ጭ");
    expect(rbInspect(toSym("a\u0084"))).toBe(':"a\\u0084"');
  });

  it("Regexp.escape escapes \\v, \\f and \\r", () => {
    expect(regexpEscape("\v\f\r")).toBe("\\v\\f\\r");
  });

  it("titlecase reads the generated Onigmo specials", () => {
    expect(capitalize("ᾳx", [])).toBe("ᾼx");
    expect(capitalize("ᾲ", [])).toBe("Ὰͅ");
    expect(capitalize("Ა", [])).toBe("ა");
    expect(capitalize("ŉx", [])).toBe("ʼNx");
    expect(capitalize("ß", [])).toBe("Ss");
    expect(swapcase("ᾈ", [])).toBe("ἀΙ");
  });

  it("Integer#** with a bignum exponent warns and answers a Float", () => {
    const write = vi.spyOn(stderr, "write").mockImplementation(() => true);
    try {
      expect(rbInspect(numericPow(2, 2n ** 64n))).toBe("Infinity");
      expect(write).toHaveBeenCalledWith("warning: in a**b, b may be too big\n");
    } finally {
      write.mockRestore();
    }
  });

  it("verify_wildcard splits an empty SAN component into no parts and raises", () => {
    expect(() => verifyWildcard("www", "")).toThrow(NoMethodError);
    expect(() => verifyWildcard("www", "")).toThrow("undefined method `length' for nil");
    expect(verifyWildcard("www", "w*")).toBe(true);
  });

  it("Shellwords.escape escapes an astral character whole, and split keeps an escaped newline", () => {
    expect(Shellwords.escape("a😀b")).toBe("a\\😀b");
    expect(Shellwords.shellwords("a\\\nb")).toEqual(["a\\\nb"]);
  });

  it("JSON.generate writes a Float as fpconv_dtoa, a Bignum whole, and raises on NaN", () => {
    expect(JSON.generate([1e-7, 2n ** 64n, 1.5])).toBe("[0.0000001,18446744073709551616,1.5]");
    expect(() => JSON.generate(NaN)).toThrow(new JSON.GeneratorError("NaN not allowed in JSON"));
    expect(rbModName(JSON.GeneratorError)).toBe("JSON::GeneratorError");
    expect(JSON.generate([new Rational(1, 2)])).toBe('["1/2"]');
    expect(JSON.prettyGenerate([1e-7])).toBe("[\n  0.0000001\n]");
    expect(JSON.prettyGenerate([new Rational(1, 2)])).toBe('[\n  "1/2"\n]');
    expect(JSON.generate(Object.assign(Object.create(null), { a: 1 }))).toBe('{"a":1}');
  });

  it("URI.parse answers URI::HTTP and URI::HTTPS", () => {
    expect(rbModName(URI.parse("http://h/").constructor)).toBe("URI::HTTP");
    expect(rbModName(URI.parse("https://h/").constructor)).toBe("URI::HTTPS");
  });

  it("Base64 decoders answer an ASCII-8BIT String, a Uint8Array", () => {
    expect(Base64.decode64("w6k=")).toEqual(Uint8Array.of(0xc3, 0xa9));
    expect(Base64.strictDecode64("AH+A/w==")).toEqual(Uint8Array.of(0x00, 0x7f, 0x80, 0xff));
    expect(Base64.urlsafeDecode64("AH-A_w")).toEqual(Uint8Array.of(0x00, 0x7f, 0x80, 0xff));
  });

  it("String#unpack reads a String's UTF-8 bytes", () => {
    expect(unpack("é", "C*")).toEqual([0xc3, 0xa9]);
    expect(unpack1("Иa", "U*")).toBe(1048);
    expect(unpack1("é", "v*")).toBe(43459);
  });

  it("Struct#inspect names its members and their values", () => {
    const Pair = Struct.new("a", "b");
    expect(rbInspect(new Pair(1, "x"))).toBe('#<struct a=1, b="x">');
    expect(rbInspect(new Pair(new Pair(null, 2.5)))).toBe(
      "#<struct a=#<struct a=nil, b=2.5>, b=nil>",
    );
  });
  it("Hash#inspect elides a recursive hash, directly or through an Array", () => {
    const h = new Hash<unknown, unknown>();
    h.store("a", h);
    expect(rbInspect(h)).toBe('{"a"=>{...}}');
    const a: unknown[] = [];
    const g = new Hash<unknown, unknown>();
    g.store("x", a);
    a.push(g);
    expect(rbInspect(g)).toBe('{"x"=>[{...}]}');
  });

  it("Hash default procs and default values answer a miss", () => {
    const d = new Hash<string, unknown>((hash: Hash<string, unknown>, key: string) => {
      hash.store(key, key.length);
      return key.length;
    });
    expect(d.get("abc")).toBe(3);
    expect(rbInspect(d)).toBe('{"abc"=>3}');
    expect(new Hash<string, unknown>(5).fetch("z", "q")).toBe("q");
    expect(rbInspect(new Hash(5))).toBe("{}");
  });

  it("Rational#* takes a Rational, and #div and #% floor through num_div", () => {
    expect(rbInspect(new Rational(-330, 643).mul(new Rational(9, 44)))).toBe("(-135/1286)");
    expect(new Rational(-207, 248).div(new Rational(-29, 42))).toBe(1);
    expect(new Rational(-734, 455).div(new Rational(2, 5))).toBe(-5);
    expect(rbInspect(new Rational(301, 100).mod(new Rational(-7, 5)))).toBe("(-119/100)");
    expect(() => new Rational(-602, 107).mod(0)).toThrow("divided by 0");
    expect(new Rational(10n ** 20n + 1n, 3).div(1)).toBe(33333333333333333333n);
  });

  it("BigDecimal#to_i floors a negative past one base word, and #round answers an Integer below 1", () => {
    expect(toD("-0.2203056023000851988005410797e15").toI()).toBe(-220305602300086);
    expect(toD("-12.5").toI()).toBe(-12);
    expect(toD("-0.165e20").round(-3)).toBe(-16500000000000000000n);
    expect(toD("1.5").round()).toBe(2);
    expect(rbInspect(toD("1.25").round(1))).toBe("0.13e1");
    expect(rbInspect(toD("2.5").round({ half: ":even" }))).toBe("0.2e1");
    expect(rbInspect(toD("2.25").round(1, { half: ":down" }))).toBe("0.22e1");
  });

  it("Range#max, #last and #min raise and answer as range.c does", () => {
    expect(() => new Range(0, null).max()).toThrow("cannot get the maximum of endless range");
    expect(new Range(1, 3.5).max()).toBe(3.5);
    expect(() => new Range(1.5, 3, true).max()).toThrow(
      "cannot exclude end value with non Integer begin value",
    );
    expect(new Range(null, 5).last()).toBe(5);
    expect(() => new Range(1, null).last()).toThrow("cannot get the last element of endless range");
    expect(new Range(3, 1).min()).toBeNull();
    expect(new Range(1, 1, true).min()).toBeNull();
    expect(() => new Range<unknown>(1, new Rational(3, 1), true).max()).toThrow(
      "cannot exclude non Integer end value",
    );
    expect(new Range("a", "d", true).max()).toBe("c");
    expect(() => new Range(1.5, 3).toA()).toThrow("can't iterate from Float");
    expect(new Range<unknown>(1, new Rational(3, 1)).toA()).toEqual([1, 2, 3]);
    expect(new Range<unknown>(1, new Rational(3, 1)).size()).toBe(3);
    expect(new Range<unknown>(new Rational(1, 3), -2.5, true).size()).toBe(0);
    expect(new Range<unknown>(new Rational(-1, 2), 2.25, true).size()).toBe(3);
  });

  it("core Range#cover? accepts a Range where #include? and #=== do not", async () => {
    vi.resetModules();
    const { Range: CoreRange } = await import("../lib/range.js");
    const range = new CoreRange<unknown>(1, 5);
    const inner = new CoreRange(2, 3);
    expect(range.cover(inner)).toBe(true);
    expect(range.isInclude(inner)).toBe(false);
    expect(range.caseEquals(inner)).toBe(false);
  });

  it("JSON.generate raises NestingError for 101 nested arrays", () => {
    let a: unknown[] = [];
    for (let i = 0; i < 100; i++) a = [a];
    expect(() => JSON.generate(a)).toThrow(new JSON.NestingError("nesting of 100 is too deep"));
    expect(() => JSON.prettyGenerate(a)).toThrow(JSON.NestingError);
    expect(new JSON.NestingError("x")).toBeInstanceOf(JSON.ParserError);
    expect(() => JSON.parse("not json")).toThrow(JSON.ParserError);
    expect(() => JSON.parse("[".repeat(101) + "]".repeat(101))).toThrow(
      new JSON.NestingError("nesting of 101 is too deep"),
    );
  });

  it("String#to_i reads only ASCII letters as digits", () => {
    expect(rbStrToI("İ", 36)).toBe(0);
    expect(rbStrToI("Zz", 36)).toBe(1295);
  });

  it("String#inspect prints a broken byte as one \\x escape", () => {
    expect(stringInspect(rbStrByteslice("ǅ", -1, 20)!)).toBe('"\\x85"');
  });

  it("String#split keeps the trailing field a limit asks for and splits awk mode on ASCII space", () => {
    expect(stringSplit("Ω", "", 4)).toEqual(["Ω", ""]);
    expect(stringSplit("ab", "", -1)).toEqual(["a", "b", ""]);
    expect(stringSplit("a\u00a0b c", " ")).toEqual(["a\u00a0b", "c"]);
    expect(stringSplit(" ", " ", 2)).toEqual([""]);
    expect(stringSplit(" ", " ")).toEqual([]);
    expect(stringSplit("a😀b", new RegExp("\\-?"))).toEqual(["a", "😀", "b"]);
  });

  it("String#match? is false for a position past the end", () => {
    expect(rbStrMatchMP({ string: "aaa" }, "a", 4)).toBe(false);
    expect(rbStrMatchMP({ string: "aaa" }, "", 3)).toBe(true);
  });

  it("String#slice! reads two arguments as an index and a length", () => {
    expect(() => sliceBang("ab", "a" as never, -1 as never)).toThrow(
      "no implicit conversion of String into Integer",
    );
    expect(sliceBang("abc", 1, 1)).toEqual(["b", "ac"]);
    expect(sliceBang("abc", /(b)/, -1)).toEqual(["b", "ac"]);
    expect(sliceBang("abc", -1.5)).toEqual(["c", "ab"]);
    expect(sliceBang("abc", /(b)(x)?/, 2)).toEqual(["", "abc"]);
  });

  it("pack and unpack answer every pack.c directive", () => {
    expect(Array.from(pack([300, 0], "w*"))).toEqual([0x82, 0x2c, 0]);
    expect(unpack(Uint8Array.of(0x82, 0x2c, 0), "w*")).toEqual([300, 0]);
    expect(Array.from(pack(["10110"], "B*"))).toEqual([0xb0]);
    expect(unpack(Uint8Array.of(0xb0), "b*")).toEqual(["00001101"]);
    expect(unpack(Uint8Array.of(0xff, 0xfe), "s<")).toEqual([-257]);
    expect(unpack(Uint8Array.of(1), "S2")).toEqual([null, null]);
    expect(Array.from(pack([1.5], "g"))).toEqual([0x3f, 0xc0, 0, 0]);
    expect(unpack1(Uint8Array.of(0x3f, 0xc0, 0, 0), "g")).toBe(1.5);
    expect(Array.from(pack([null], "p"))).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(unpack(new Uint8Array(8), "P")).toEqual([null]);
    expect(unpack(Uint8Array.of(97, 0, 98), "Z*Z*")).toEqual([
      Uint8Array.of(97),
      Uint8Array.of(98),
    ]);
  });

  it("unpack p and P read back the Strings the same pack result associates", () => {
    const packed = pack(["ab", null], "pp");
    expect(unpack(packed, "pp")).toEqual(["ab", null]);
    expect(unpack1(pack(["ab"], "P"), "P")).toEqual(Uint8Array.of(97));
    expect(() => unpack(Uint8Array.of(1, 0, 0, 0, 0, 0, 0, 0), "p")).toThrow(
      "no associated pointer",
    );
    packed[0] ^= 0xff;
    expect(() => unpack(packed, "p")).toThrow("non associated pointer");
    expect(() => Struct.new("a", { foo: 1 } as { keywordInit?: unknown })).toThrow(
      "unknown keyword: :foo",
    );
  });

  it("Struct.new keyword_init assigns by name and rejects unknown keywords", () => {
    const Kw = Struct.new("a", "b", { keywordInit: true });
    expect(Kw.keywordInit()).toBe(true);
    expect(new Kw({ b: 2, a: 1 }).toA()).toEqual([1, 2]);
    expect(() => new Kw({ c: 1 })).toThrow("unknown keywords: c");
    expect(() => new Kw(1, 2)).toThrow("wrong number of arguments (given 2, expected 0)");
    const Any = Struct.new("a", "b");
    expect(Any.keywordInit()).toBe(null);
    expect(new Any({ a: 1 }).toA()).toEqual([{ a: 1 }, null]);
  });

  it("Range#size over BigDecimal endpoints runs ruby_num_interval_step_size's generic arm", () => {
    expect(new Range(new BigDecimal("1"), new BigDecimal("3")).size()).toBe(3);
    expect(new Range(new BigDecimal("1"), new BigDecimal("3"), true).size()).toBe(2);
  });

  it("Range#step answers an Enumerator::ArithmeticSequence on its numeric arms", () => {
    expect(new Range(1, 5).step(2)).toBeInstanceOf(Enumerator.ArithmeticSequence);
    expect(() => new Range(null, 7).step(2).first(3)).toThrow("nil can't be coerced into Integer");
    expect(new Range(new Rational(-7n, 1n), null).step(2).first(3).map(String)).toEqual([
      "-7/1",
      "-5",
      "-3",
    ]);
    const out: unknown[] = [];
    new Range(7, 7.75, true).step(1, (x) => out.push(x));
    const big = 2n ** 70n;
    expect(new Range(big, big + 2n).step(1).first(2)).toEqual([big, big + 1n]);
    expect(new BigDecimal("7").div(1.5)).toBe(4);
    expect(new BigDecimal("7").div(0.1)).toBe(70);
    expect(out.map((x) => rbInspect(x))).toEqual(["7.0"]);
  });

  it("String#grapheme_clusters applies MRI's Unicode 15.0 rules, not Intl.Segmenter's", () => {
    expect(graphemeClusters("\u0ccd\u1ad8")).toEqual(["\u0ccd", "\u1ad8"]);
    expect(graphemeClusters("\r\n\u{1f468}\u200d\u{1f469}")).toEqual([
      "\r\n",
      "\u{1f468}\u200d\u{1f469}",
    ]);
  });
});
