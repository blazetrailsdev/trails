import { RegexpError } from "../lib/regexp.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toS } from "../lib/object.js";
import { rbEqual } from "../lib/rb-equal.js";
import {
  rbRegEqual,
  rbRegInitStr,
  rbRegMatchP,
  rbRegSUnion,
  rbRegSource,
  rbRegToS,
  regexpEscape,
} from "../lib/regexp.js";

describe("regexpEscape", () => {
  it("escapes the characters a JS RegExp gives meaning to", () => {
    expect(regexpEscape("a.b*c+d?e^f$g{h}i(j)k|l[m]n\\o")).toBe(
      "a\\.b\\*c\\+d\\?e\\^f\\$g\\{h\\}i\\(j\\)k\\|l\\[m\\]n\\\\o",
    );
  });

  it("matches the literal it was given", () => {
    const literal = "a.b*c[d]";
    expect(new RegExp(`^${regexpEscape(literal)}$`).test(literal)).toBe(true);
    expect(new RegExp(`^${regexpEscape(literal)}$`).test("axbxcxdx")).toBe(false);
  });

  it("escapes -, # and space as MRI does", () => {
    expect(regexpEscape("a-b#c d")).toBe("a\\-b\\#c\\ d");
    expect(new RegExp(`^${regexpEscape("a-b#c d")}$`).test("a-b#c d")).toBe(true);
  });
});

describe("rbRegSource", () => {
  it("answers the source MRI keeps, with a bare slash", () => {
    expect(rbRegSource(/a\/b/i)).toBe("a/b");
    expect(rbRegSource(/[/]\\/)).toBe("[/]\\\\");
    expect(rbRegSource(new RegExp(""))).toBe("");
  });

  it("answers the Ruby source of a pattern built from one", () => {
    expect(rbRegSource(rbRegInitStr("(?-mix:foo)"))).toBe("(?-mix:foo)");
    expect(rbRegSource(rbRegInitStr("\\Aa\\z"))).toBe("\\Aa\\z");
  });
});

describe("rbRegToS", () => {
  it("embeds the options the pattern carries and turns the others off", () => {
    expect(rbRegToS(/ab+c/)).toBe("(?-ims:ab+c)");
    expect(rbRegToS(/ab+c/is)).toBe("(?is-m:ab+c)");
    expect(rbRegToS(/a/ims)).toBe("(?ims:a)");
  });

  it("means the same spliced into a pattern with other options", () => {
    expect(new RegExp(`x${rbRegToS(/^a.b/)}`, "ims").test("x\na\nb")).toBe(false);
    expect(new RegExp(`x${rbRegToS(/A/i)}`).test("xa")).toBe(true);
  });

  it("is what interpolating a Regexp gives", () => {
    expect(toS(/a/i)).toBe("(?i-ms:a)");
  });
});

const Native = RegExp;

function withoutModifiers(): void {
  vi.stubGlobal(
    "RegExp",
    new Proxy(Native, {
      construct: (target, [pattern, flags]: [string | RegExp, string?]) =>
        new target(String(pattern).replace(/^(?=[^]*\(\?(?!:)[ims-]+:)/, "(?"), flags),
    }),
  );
}

describe("rbRegToS on an engine without regexp modifiers", () => {
  afterEach(() => void vi.unstubAllGlobals());

  it("matches what the modifier form matches for buildReadQueryRegexp's inputs", () => {
    const comment = /(?:--.*\n)|\/\*(?:[^*]|\*[^/])*\*\//;
    const build = (...parts: string[]): RegExp => {
      const res = parts.map((part) => new RegExp(part, "i"));
      return new RegExp(`^(?:[(\\s]|${rbRegToS(comment)})*${rbRegToS(rbRegSUnion(...res))}`);
    };
    const parts = ["close", "desc", "pragma", "select", "with"];
    const modifiers = build(...parts);
    withoutModifiers();
    const lowered = build(...parts);
    expect(modifiers.source).toContain("(?i-ms:pragma)");
    expect(lowered.source).toContain("(?:[pP][rR][aA][gG][mM][aA])");
    for (const sql of [
      "PRAGMA table_info(x)",
      "  (select 1)",
      "-- c\nSeLeCt 1",
      "/* SELECT * */ WITH a AS (b)",
      "/* select */ insert into a",
      "INSERT INTO a SELECT 1",
      "update a",
      "",
    ]) {
      expect(lowered.test(sql)).toBe(modifiers.test(sql));
    }
  });

  it("writes i, m and s into the source", () => {
    const patterns = [
      /[a-fX_-c\x41-\x43]+\x4apé/i,
      /[^k-m]\w(?<Name>q)\k<Name>\./i,
      /^a.b$/ms,
      /^a.b$/,
      /[.^$]x/ims,
      /[à-þ]Q/i,
    ];
    const strings = [
      "A",
      "bJPÉ",
      "fFjpé",
      "akqq.",
      "n1qq.",
      "a\nb",
      "x\na\nb\ny",
      "$X",
      "^x",
      "Éq",
      "×q",
    ];
    const modifiers = patterns.map((re) => new RegExp(`(?:${rbRegToS(re)})`, "ms"));
    withoutModifiers();
    const lowered = patterns.map((re) => new RegExp(`(?:${rbRegToS(re)})`, "ms"));
    for (const [i, re] of lowered.entries()) {
      for (const string of strings) {
        expect([re.source, string, re.test(string)]).toEqual([
          re.source,
          string,
          modifiers[i].test(string),
        ]);
      }
    }
  });
});

describe("rbRegEqual", () => {
  it("compares source and options, not identity", () => {
    expect(rbRegEqual(/^/, /^/)).toBe(true);
    expect(rbRegEqual(/^/, /^/m)).toBe(false);
    expect(rbRegEqual(/^/, /$/)).toBe(false);
    expect(rbRegEqual(/^/, "^")).toBe(false);
    expect(rbRegEqual(/a/g, /a/u)).toBe(true);
    expect(rbRegEqual(/a/gi, /a/)).toBe(false);
    expect(rbEqual(/a/, /a/)).toBe(true);
    expect(rbEqual("a", /a/)).toBe(false);
  });
});

describe("Regexp MRI option spelling (trails)", () => {
  it("to_s spells MRI's option letters under the onig syntax", () => {
    expect(rbRegToS(/ab+c/, "onig")).toBe("(?-mix:ab+c)");
    expect(rbRegToS(/.*/s, "onig")).toBe("(?m-ix:.*)");
    expect(rbRegToS(/a/is, "onig")).toBe("(?mi-x:a)");
    expect(rbRegToS(/^a/m, "onig")).toBe("(?-mix:^a)");
    expect(rbRegToS(/a/dgimsuy, "onig")).toBe("(?mi-x:a)");
    expect(rbRegToS(new RegExp("a", "v"), "onig")).toBe("(?-mix:a)");
  });

  it("Regexp.new reads MRI's to_s back", () => {
    for (const re of [/ab+c/, /.*/s, /a/is, /a(b|c)\)/i]) {
      const loaded = rbRegInitStr(rbRegToS(re, "onig"));
      expect([loaded.source, loaded.flags]).toEqual([re.source, re.flags]);
    }
    for (const pattern of ["(?m:a)(b)", "(?i:a)|(?i:b)", "(?i:a)(?-i:b)", "(?i:a)[)]"]) {
      const loaded = rbRegInitStr(pattern);
      expect(rbRegToS(loaded, "onig")).toBe(`(?-mix:${pattern})`);
      expect(loaded.flags).toBe("");
    }
    const classed = rbRegInitStr("(?i-mx:[)(]\\))");
    expect([classed.source, classed.flags]).toEqual(["[)(]\\)", "i"]);
    const bare = rbRegInitStr("(?-mix:a)");
    expect([bare.source, bare.flags]).toEqual(["a", ""]);
    expect(rbRegInitStr("a+").source).toBe("a+");
    expect(() => rbRegInitStr("(?x: a )")).toThrow(RegexpError);
    expect(() => rbRegInitStr("(a")).toThrow(RegexpError);
  });

  it("to_s merges an option group that spans the pattern", () => {
    expect(rbRegToS(new RegExp("(?:a)"), "onig")).toBe("(?-mix:a)");
    expect(rbRegToS(new RegExp("(?:a)(?:b)"), "onig")).toBe("(?-mix:(?:a)(?:b))");
    expect(rbRegToS(new RegExp("(?-i:a)", "i"), "onig")).toBe("(?-mix:a)");
    expect(rbRegToS(new RegExp("(?s:a)", "i"), "onig")).toBe("(?mi-x:a)");
    expect(rbRegToS(new RegExp(""), "onig")).toBe("(?-mix:)");
    for (const pattern of ["(?i-mx:abc)", "(?-mix:(?:a))", "(?-mix:(?:a)(?:b))", "(?-mix:)"]) {
      expect(rbRegToS(rbRegInitStr(pattern), "onig")).toBe(pattern);
    }
  });

  it("Regexp.new reads MRI's option letters in a group inside the pattern", () => {
    const pattern = "(?mi-x:.)(?i--x:a)[(?m:]";
    const re = rbRegInitStr(pattern);
    expect(re.test("\nA(")).toBe(true);
    expect(re.test("\nAb")).toBe(false);
    expect(rbRegToS(re, "onig")).toBe(`(?-mix:${pattern})`);
  });

  it("Regexp.new names Onigmo's reason and the pattern in its error", () => {
    const cases: [string, string][] = [
      ["(a", "end pattern with unmatched parenthesis: /(a/"],
      ["a)", "unmatched close parenthesis: /a)/"],
      ["[a", "premature end of char-class: /[a/"],
      ["(?-mix:[b-a])", "empty range in char class: /(?-mix:[b-a])/"],
      ["?/", "target of repeat operator is not specified: /?\\//"],
      ["(?k:a)", "undefined group option: /(?k:a)/"],
      ["(?m-i", "end pattern in group: /(?m-i/"],
    ];
    for (const [pattern, message] of cases) {
      expect(() => rbRegInitStr(pattern), pattern).toThrow(new RegexpError(message));
    }
  });
});

describe("rbRegMatchP", () => {
  it("answers whether the pattern matches", () => {
    expect(rbRegMatchP(/b/, "abc")).toBe(true);
    expect(rbRegMatchP(/x/, "abc")).toBe(false);
  });

  it("is false for nil", () => {
    expect(rbRegMatchP(/.*/, null)).toBe(false);
  });

  it("answers the same on every call for a g-flagged pattern", () => {
    const re = /^ignored_/g;
    expect(rbRegMatchP(re, "ignored_fk")).toBe(true);
    expect(rbRegMatchP(re, "ignored_fk")).toBe(true);
    expect(re.lastIndex).toBe(0);
  });

  it("answers the same on every call for a y-flagged pattern", () => {
    const re = /ignored_/y;
    expect(rbRegMatchP(re, "ignored_fk")).toBe(true);
    expect(rbRegMatchP(re, "ignored_fk")).toBe(true);
    expect(re.lastIndex).toBe(0);
  });

  it("leaves a lastIndex the caller set where it was", () => {
    const re = /a/g;
    re.lastIndex = 2;
    expect(rbRegMatchP(re, "abc")).toBe(true);
    expect(re.lastIndex).toBe(2);
  });
});

describe("rbRegSUnion", () => {
  it("escapes and joins Strings", () => {
    expect(rbRegSUnion("a.b").source).toBe("a\\.b");
    expect(rbRegSUnion(["a.b"]).source).toBe("a\\.b");
    expect(rbRegSUnion("skiing", "sledding").source).toBe("skiing|sledding");
    expect(rbRegSUnion(["id", "na|me"]).source).toBe("id|na\\|me");
    expect(rbRegSUnion(["id", "na|me"]).test("na|me")).toBe(true);
    expect(rbRegSUnion(["id", "na|me"]).test("me")).toBe(false);
  });

  it("returns a lone Regexp itself", () => {
    const re = /c/i;
    expect(rbRegSUnion(re)).toBe(re);
    expect(rbRegSUnion([re])).toBe(re);
  });

  it("embeds each Regexp with its own options", () => {
    const re = rbRegSUnion(/a/i, /b/);
    expect(re.source).toBe("(?i-ms:a)|(?-ims:b)");
    expect(re.flags).toBe("");
    expect(re.test("A")).toBe(true);
    expect(re.test("B")).toBe(false);
  });

  it("mixes Strings and Regexps", () => {
    const re = rbRegSUnion("a.b", /c/i, /d/s);
    expect(re.source).toBe("a\\.b|(?i-ms:c)|(?s-im:d)");
    expect(re.test("a.b")).toBe(true);
    expect(re.test("axb")).toBe(false);
    expect(re.test("C")).toBe(true);
  });

  it("is /(?!)/ for no patterns", () => {
    expect(rbRegSUnion().source).toBe("(?!)");
    expect(rbRegSUnion([]).source).toBe("(?!)");
    expect(rbRegSUnion().test("")).toBe(false);
  });

  it("names what MRI refuses, and escapes the source as rb_reg_expr_str does", () => {
    const cases: [string, string][] = [
      ["(?<1a>x)", "invalid group name <1a>: /(?<1a>x)/"],
      ["(?<a", "invalid group name <a>: /(?<a/"],
      ["(?<>x)", "group name is empty: /(?<>x)/"],
      ["(?<n)a>b)", "invalid group name <n)a>b)>: /(?<n)a>b)/"],
      ["a{2,1}", "upper is smaller than lower in repeat range: /a{2,1}/"],
      ["\u00e9(", "end pattern with unmatched parenthesis: /\u00e9(/"],
      ["\u00e9/(", "end pattern with unmatched parenthesis: /\\u00E9\\/(/"],
      ["\u{1f600}/(", "end pattern with unmatched parenthesis: /\\u{1F600}\\/(/"],
    ];
    for (const [pattern, message] of cases) {
      expect(() => rbRegInitStr(pattern)).toThrow(new RegexpError(message));
    }
    expect(rbRegToS(new RegExp("\u00e9/"), "onig")).toBe("(?-mix:\u00e9\\/)");
  });
});
