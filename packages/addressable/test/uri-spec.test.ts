import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { beforeEach, describe, expect, it } from "vitest";
import { URI } from "../lib/uri.js";

let uri: URI;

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
