import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import { URI } from "../lib/uri.js";

let uri: URI;

function invalidURIError(message: RegExp): Error {
  return expect.objectContaining({
    constructor: URI.InvalidURIError,
    message: expect.stringMatching(message),
  });
}

describe("when created with a non-numeric port number", () => {
  it("should raise an error", () => {
    expect(() => {
      new URI({ port: "bogus" });
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when created with a invalid encoded port number", () => {
  it("should raise an error", () => {
    expect(() => {
      new URI({ port: "%eb" });
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when created with a port number with a line break", () => {
  it('should raise an error for "8080\\n"', () => {
    expect(() => {
      new URI({ host: "example.com", port: "8080\n" });
    }).toThrow(URI.InvalidURIError);
  });

  it('should raise an error for "\\n8080"', () => {
    expect(() => {
      new URI({ host: "example.com", port: "\n8080" });
    }).toThrow(URI.InvalidURIError);
  });

  it('should raise an error for "80\\nx"', () => {
    expect(() => {
      new URI({ host: "example.com", port: "80\nx" });
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when assigned a port number with a line break", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com:8080/")!;
  });

  it('should raise an error for "81\\n"', () => {
    expect(() => {
      uri.port = "81\n";
    }).toThrow(URI.InvalidURIError);
    expect(uri.port).toBe(8080);
    expect(uri.toString()).toBe("http://example.com:8080/");
  });

  it('should raise an error for "\\n81"', () => {
    expect(() => {
      uri.port = "\n81";
    }).toThrow(URI.InvalidURIError);
    expect(uri.port).toBe(8080);
    expect(uri.toString()).toBe("http://example.com:8080/");
  });

  it('should raise an error for "81\\nx"', () => {
    expect(() => {
      uri.port = "81\nx";
    }).toThrow(URI.InvalidURIError);
    expect(uri.port).toBe(8080);
    expect(uri.toString()).toBe("http://example.com:8080/");
  });

  it('should raise an error for "x\\n81"', () => {
    expect(() => {
      uri.port = "x\n81";
    }).toThrow(URI.InvalidURIError);
    expect(uri.port).toBe(8080);
    expect(uri.toString()).toBe("http://example.com:8080/");
  });

  it('should raise an error for ":\\n81"', () => {
    expect(() => {
      uri.port = ":\n81";
    }).toThrow(URI.InvalidURIError);
    expect(uri.port).toBe(8080);
    expect(uri.toString()).toBe("http://example.com:8080/");
  });

  it('should raise an error for "81\\r\\n"', () => {
    expect(() => {
      uri.port = "81\r\n";
    }).toThrow(URI.InvalidURIError);
    expect(uri.port).toBe(8080);
    expect(uri.toString()).toBe("http://example.com:8080/");
  });

  it('should raise an error for "%0A81"', () => {
    expect(() => {
      uri.port = "%0A81";
    }).toThrow(URI.InvalidURIError);
    expect(uri.port).toBe(8080);
    expect(uri.toString()).toBe("http://example.com:8080/");
  });

  it("should still accept a port number without one", () => {
    uri.port = "81";
    expect(uri.port).toBe(81);
  });
});

describe("when created with a scheme but no hierarchical segment", () => {
  it("should raise an error", () => {
    expect(() => {
      URI.parse("http:");
    }).toThrow(URI.InvalidURIError);
  });
});

describe("quote handling", () => {
  describe("in host name", () => {
    it("should raise an error for single quote", () => {
      expect(() => {
        URI.parse('http://local"host/');
      }).toThrow(URI.InvalidURIError);
    });
  });
});

describe("newline normalization", () => {
  it("should not accept newlines in scheme", () => {
    expect(() => {
      URI.parse("ht%0atp://localhost/");
    }).toThrow(URI.InvalidURIError);
  });

  it("should not accept newline in hostname", () => {
    uri = URI.parse("http://localhost/")!;
    expect(() => {
      uri.host = "local\nhost";
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when created with ambiguous path", () => {
  it("should raise an error", () => {
    expect(() => {
      URI.parse("::http");
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when created with an invalid host", () => {
  it("should raise an error", () => {
    expect(() => {
      new URI({ host: "<invalid>" });
    }).toThrow(URI.InvalidURIError);
  });
});

describe("when created with a host consisting of sub-delims characters", () => {
  it("should not raise an error", () => {
    expect(() => {
      new URI({ host: URI.CharacterClasses.SUB_DELIMS.replace(/\\/g, "") });
    }).not.toThrow();
  });
});

describe("when created with a host consisting of unreserved characters", () => {
  it("should not raise an error", () => {
    expect(() => {
      new URI({ host: URI.CharacterClasses.UNRESERVED.replace(/\\/g, "") });
    }).not.toThrow();
  });
});

describe("when created from nil components", () => {
  beforeEach(() => {
    uri = new URI();
  });

  it("should have an empty path", () => {
    expect(uri.path).toBe("");
  });

  it("should be an empty uri", () => {
    expect(uri.toString()).toBe("");
  });

  it("should raise an error if the scheme is set to whitespace", () => {
    expect(() => {
      uri.scheme = "\t \n";
    }).toThrow(invalidURIError(/'\t \n'/));
  });

  it("should raise an error if the scheme is set to all digits", () => {
    expect(() => {
      uri.scheme = "123";
    }).toThrow(invalidURIError(/'123'/));
  });

  it("should raise an error if the scheme begins with a digit", () => {
    expect(() => {
      uri.scheme = "1scheme";
    }).toThrow(invalidURIError(/'1scheme'/));
  });

  it("should raise an error if the scheme begins with a plus", () => {
    expect(() => {
      uri.scheme = "+scheme";
    }).toThrow(invalidURIError(/'\+scheme'/));
  });

  it("should raise an error if the scheme begins with a dot", () => {
    expect(() => {
      uri.scheme = ".scheme";
    }).toThrow(invalidURIError(/'\.scheme'/));
  });

  it("should raise an error if the scheme begins with a dash", () => {
    expect(() => {
      uri.scheme = "-scheme";
    }).toThrow(invalidURIError(/'-scheme'/));
  });

  it("should raise an error if the scheme contains an illegal character", () => {
    expect(() => {
      uri.scheme = "scheme!";
    }).toThrow(invalidURIError(/'scheme!'/));
  });

  it("should raise an error if the scheme contains whitespace", () => {
    expect(() => {
      uri.scheme = "sch eme";
    }).toThrow(invalidURIError(/'sch eme'/));
  });

  it("should raise an error if the scheme contains a newline", () => {
    expect(() => {
      uri.scheme = "sch\neme";
    }).toThrow(URI.InvalidURIError);
  });

  for (const value of [true, false]) {
    it(`should raise a TypeError when the scheme of '' is set to ${value}`, () => {
      const target = URI.parse("")!;
      expect(() => {
        target.scheme = value as unknown as string;
      }).toThrow(
        expect.objectContaining({
          constructor: TypeError,
          message: `Can't convert ${rbObjClassname(value)} into String.`,
        }),
      );
      expect(target.toString()).toBe("");
    });

    it(`should raise a TypeError when the scheme of '/path' is set to ${value}`, () => {
      const target = URI.parse("/path")!;
      expect(() => {
        target.scheme = value as unknown as string;
      }).toThrow(
        expect.objectContaining({
          constructor: TypeError,
          message: `Can't convert ${rbObjClassname(value)} into String.`,
        }),
      );
      expect(target.toString()).toBe("/path");
    });

    it(`should raise a TypeError when the scheme of 'http://example.com/path?q#f' is set to ${value}`, () => {
      const target = URI.parse("http://example.com/path?q#f")!;
      expect(() => {
        target.scheme = value as unknown as string;
      }).toThrow(
        expect.objectContaining({
          constructor: TypeError,
          message: `Can't convert ${rbObjClassname(value)} into String.`,
        }),
      );
      expect(target.toString()).toBe("http://example.com/path?q#f");
    });
  }
});

describe("when assigning query values", () => {
  beforeEach(() => {
    uri = new URI();
  });

  it("should correctly assign {:a => 'a', :b => ['c', 'd', 'e']}", () => {
    uri.setQueryValues({ a: "a", b: ["c", "d", "e"] });
    expect(uri.query).toBe("a=a&b=c&b=d&b=e");
  });

  it("should raise an error attempting to assign {'a' => {'b' => ['c']}}", () => {
    expect(() => {
      uri.setQueryValues({ a: { b: ["c"] } } as never);
    }).toThrow(TypeError);
  });

  it("should raise an error attempting to assign {:b => '2', :a => {:c => '1'}}", () => {
    expect(() => {
      uri.setQueryValues({ b: "2", a: { c: "1" } } as never);
    }).toThrow(TypeError);
  });

  it("should raise an error attempting to assign {:a => 'a', :b => [{:c => 'c', :d => 'd'}, {:e => 'e', :f => 'f'}]}", () => {
    expect(() => {
      uri.setQueryValues({
        a: "a",
        b: [
          { c: "c", d: "d" },
          { e: "e", f: "f" },
        ],
      } as never);
    }).toThrow(TypeError);
  });

  it("should raise an error attempting to assign {:a => 'a', :b => [{:c => true, :d => 'd'}, {:e => 'e', :f => 'f'}]}", () => {
    expect(() => {
      uri.setQueryValues({
        a: "a",
        b: [
          { c: true, d: "d" },
          { e: "e", f: "f" },
        ],
      } as never);
    }).toThrow(TypeError);
  });

  it("should raise an error attempting to assign {:a => 'a', :b => {:c => true, :d => 'd'}}", () => {
    expect(() => {
      uri.setQueryValues({ a: "a", b: { c: true, d: "d" } } as never);
    }).toThrow(TypeError);
  });

  it("should raise an error attempting to assign {:a => 'a', :b => {:c => true, :d => 'd'}}", () => {
    expect(() => {
      uri.setQueryValues({ a: "a", b: { c: true, d: "d" } } as never);
    }).toThrow(TypeError);
  });

  it("should correctly assign {:a => 1, :b => 1.5}", () => {
    uri.setQueryValues({ a: 1, b: 1.5 });
    expect(uri.query).toBe("a=1&b=1.5");
  });

  it("should raise an error attempting to assign {:z => 1, :f => [2, {999.1 => [3,'4']}, ['h', 'i']], :a => {:b => ['c', 'd'], :e => true, :y => 0.5}}", () => {
    expect(() => {
      uri.setQueryValues({
        z: 1,
        f: [2, { "999.1": [3, "4"] }, ["h", "i"]],
        a: { b: ["c", "d"], e: true, y: 0.5 },
      } as never);
    }).toThrow(TypeError);
  });

  it("should correctly assign {}", () => {
    uri.setQueryValues({});
    expect(uri.query).toBe("");
  });

  it("should correctly assign nil", () => {
    uri.setQueryValues(null);
    expect(uri.query).toBe(null);
  });

  it("should correctly assign [['b', 'c'], ['b', 'a'], ['a', 'a']]", () => {
    uri.setQueryValues([
      ["b", "c"],
      ["b", "a"],
      ["a", "a"],
    ]);
    expect(uri.query).toBe("b=c&b=a&a=a");
  });

  it("should preserve query string order", () => {
    const queryString = "abcdefghijklmnopqrstuvwxyz"
      .split("")
      .reverse()
      .map((e) => `${e}=${e}`)
      .join("&");
    uri.query = queryString;
    const originalUri = uri.toString();
    uri.setQueryValues(uri.queryValues(Array));
    expect(uri.toString()).toBe(originalUri);
  });
});

describe("when parsed from '?'", () => {
  beforeEach(() => {
    uri = URI.parse("?")!;
  });

  it("should have the correct return type", () => {
    expect(uri.queryValues()).toEqual({});
    expect(uri.queryValues(Object)).toEqual({});
    expect(uri.queryValues(Array)).toEqual([]);
  });
});

describe("when parsed from '?one=1&two=2&three=3'", () => {
  beforeEach(() => {
    uri = URI.parse("?one=1&two=2&three=3")!;
  });

  it("should have the correct query values", () => {
    expect(uri.queryValues()).toEqual({ one: "1", two: "2", three: "3" });
  });

  it("should raise an error for invalid return type values", () => {
    expect(() => {
      uri.queryValues(Number as never);
    }).toThrow(ArgumentError);
  });

  it("should have the correct array query values", () => {
    expect(uri.queryValues(Array)).toEqual([
      ["one", "1"],
      ["two", "2"],
      ["three", "3"],
    ]);
  });
});

describe("when parsed from '?one=1=uno&two=2=dos'", () => {
  beforeEach(() => {
    uri = URI.parse("?one=1=uno&two=2=dos")!;
  });

  it("should have the correct query values", () => {
    expect(uri.queryValues()).toEqual({ one: "1=uno", two: "2=dos" });
  });

  it("should have the correct array query values", () => {
    expect(uri.queryValues(Array)).toEqual([
      ["one", "1=uno"],
      ["two", "2=dos"],
    ]);
  });
});

describe("when parsed from '?one[two][three]=four'", () => {
  beforeEach(() => {
    uri = URI.parse("?one[two][three]=four")!;
  });

  it("should have the correct query values", () => {
    expect(uri.queryValues()).toEqual({ "one[two][three]": "four" });
  });

  it("should have the correct array query values", () => {
    expect(uri.queryValues(Array)).toEqual([["one[two][three]", "four"]]);
  });
});

describe("when parsed from '?one.two.three=four'", () => {
  beforeEach(() => {
    uri = URI.parse("?one.two.three=four")!;
  });

  it("should have the correct query values", () => {
    expect(uri.queryValues()).toEqual({ "one.two.three": "four" });
  });

  it("should have the correct array query values", () => {
    expect(uri.queryValues(Array)).toEqual([["one.two.three", "four"]]);
  });
});

describe("when parsed from '?one[two][three]=four&one[two][five]=six'", () => {
  beforeEach(() => {
    uri = URI.parse("?one[two][three]=four&one[two][five]=six")!;
  });

  it("should have the correct query values", () => {
    expect(uri.queryValues()).toEqual({ "one[two][three]": "four", "one[two][five]": "six" });
  });

  it("should have the correct array query values", () => {
    expect(uri.queryValues(Array)).toEqual([
      ["one[two][three]", "four"],
      ["one[two][five]", "six"],
    ]);
  });
});

describe("when parsed from '?one=two&one=three'", () => {
  beforeEach(() => {
    uri = URI.parse("?one=two&one=three&one=four")!;
  });

  it("should have correct array query values", () => {
    expect(uri.queryValues(Array)).toEqual([
      ["one", "two"],
      ["one", "three"],
      ["one", "four"],
    ]);
  });

  it("should handle assignment with keys of mixed type", () => {
    uri.setQueryValues({ ...(uri.queryValues(Object) as Record<string, string>), one: "three" });
    expect(uri.queryValues(Object)).toEqual({ one: "three" });
  });
});

describe("when parsed from 'http://example.com/?q=a+b'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?q=a+b")!;
  });

  it("should have query_values of {'q' => 'a b'}", () => {
    expect(uri.queryValues()).toEqual({ q: "a b" });
  });
});

describe("when parsed from 'example.com?q=a+b'", () => {
  beforeEach(() => {
    uri = URI.parse("example.com?q=a+b")!;
  });

  it("should have query_values of {'q' => 'a b'}", () => {
    expect(uri.queryValues()).toEqual({ q: "a b" });
  });
});

describe("when parsed from 'mailto:?q=a+b'", () => {
  beforeEach(() => {
    uri = URI.parse("mailto:?q=a+b")!;
  });

  it("should have query_values of {'q' => 'a+b'}", () => {
    expect(uri.queryValues()).toEqual({ q: "a+b" });
  });
});

describe("when parsed from 'http://example.com/?q='", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?q=")!;
  });

  it("should have query_values of {'q' => ''}", () => {
    expect(uri.queryValues()).toEqual({ q: "" });
  });
});

describe("when parsed from 'http://example.com/?q&&x=b'", () => {
  beforeEach(() => {
    uri = URI.parse("http://example.com/?q&&x=b")!;
  });

  it("should have query_values of {'q' => true, 'x' => 'b'}", () => {
    expect(uri.queryValues()).toEqual({ q: null, x: "b" });
  });
});

describe("when encoding a multibyte string", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.encodeComponent("günther")).toBe("g%C3%BCnther");
  });

  it("should result in correct percent encoded sequence", () => {
    expect(URI.encodeComponent("günther", /[^a-zA-Z0-9:/?#[\]@!$&'()*+,;=\-._~]/)).toBe(
      "g%C3%BCnther",
    );
  });
});

describe("when unencoding a multibyte string", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.unencodeComponent("g%C3%BCnther")).toBe("günther");
  });
});

describe("when partially unencoding a string", () => {
  it("should unencode all characters by default", () => {
    expect(URI.unencode("%%25~%7e+%2b", String)).toBe("%%~~++");
  });

  it("should unencode characters not in leave_encoded", () => {
    expect(URI.unencode("%%25~%7e+%2b", String, "~")).toBe("%%~%7e++");
  });

  it("should leave characters in leave_encoded alone", () => {
    expect(URI.unencode("%%25~%7e+%2b", String, "%~+")).toBe("%%25~%7e+%2b");
  });
});

describe("when unencoding a bogus object", () => {
  it("should raise a TypeError", () => {
    expect(() => {
      URI.unencodeComponent(42);
    }).toThrow(TypeError);
  });

  it("should raise a TypeError", () => {
    expect(() => {
      URI.unencode("/path?g%C3%BCnther", Number as never);
    }).toThrow(TypeError);
  });
});

describe("when encoding a string with existing encodings to upcase", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.encodeComponent("JK%4c", "0-9A-IKM-Za-z%", "L")).toBe("%4AK%4C");
  });
});

describe("when encoding a string with ASCII chars 0-15", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.encodeComponent("one\ntwo")).toBe("one%0Atwo");
  });

  it("should result in correct percent encoded sequence", () => {
    expect(URI.encodeComponent("one\ntwo", /[^a-zA-Z0-9:/?#[\]@!$&'()*+,;=\-._~]/)).toBe(
      "one%0Atwo",
    );
  });
});

class SuperString {
  private string: string;

  constructor(string: unknown) {
    this.string = String(string);
  }

  toStr(): string {
    return this.string;
  }
}

describe("when normalizing a non-String object", () => {
  it("should correctly parse anything with a 'to_str' method", () => {
    URI.normalizeComponent(new SuperString(42));
  });

  it("should raise a TypeError for objects than cannot be converted", () => {
    expect(() => {
      URI.normalizeComponent(42);
    }).toThrow(TypeError);
  });

  it("should raise a TypeError for objects than cannot be converted", () => {
    expect(() => {
      URI.normalizeComponent("component", 42 as never);
    }).toThrow(TypeError);
  });
});

describe("when normalizing a partially encoded string", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.normalizeComponent("partially % encoded%21")).toBe("partially%20%25%20encoded!");
  });

  it("should result in correct percent encoded sequence", () => {
    expect(URI.normalizeComponent("partially %25 encoded!")).toBe("partially%20%25%20encoded!");
  });
});

describe("when normalizing a unicode sequence", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.normalizeComponent("/C%CC%A7")).toBe("/%C3%87");
  });

  it("should result in correct percent encoded sequence", () => {
    expect(URI.normalizeComponent("/%C3%87")).toBe("/%C3%87");
  });
});

describe("when normalizing a multibyte string", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.normalizeComponent("günther")).toBe("g%C3%BCnther");
  });

  it("should result in correct percent encoded sequence", () => {
    expect(URI.normalizeComponent("g%C3%BCnther")).toBe("g%C3%BCnther");
  });
});

describe("when normalizing a string but leaving some characters encoded", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.normalizeComponent("%58X%59Y%5AZ", "0-9a-zXY", "Y")).toBe("XX%59Y%5A%5A");
  });

  it("should not modify the character class", () => {
    const characterClass = "0-9a-zXY";

    const characterClassCopy = characterClass;

    URI.normalizeComponent("%58X%59Y%5AZ", characterClass, "Y");

    expect(characterClass).toBe(characterClassCopy);
  });
});

describe("when normalizing pct-encoded reserved characters", () => {
  it("leaves U+037E out of NFC with any character class", () => {
    expect(URI.normalizeComponent("a%CD%BEb", "a-z;")).toBe("a%CD%BEb");
    expect(URI.normalizeComponent("a%CD%BEb", "a-z;", "/")).toBe("a%CD%BEb");
    expect(URI.normalizeComponent("a;%41", /[^a-zA-Z;%]/, "%")).toBe("a%CD%BEA");
  });
});

describe("when parsing a non-String object", () => {
  it("should correctly parse anything with a 'to_str' method", () => {
    URI.parse(new SuperString(42));
  });
});
