import { beforeEach, describe, expect, it } from "vitest";
import { URI } from "../lib/uri.js";

let uri: URI;

beforeEach(() => {
  uri = new URI();
});

describe("when given a UTF-8 query", () => {
  it("should correctly convert to and from query values", () => {
    uri = URI.parse("http://example.com/")!;
    uri.setQueryValues({ "?uestion mark": "=sign", hello: "günther" });
    expect(uri.query).toBe("%3Fuestion%20mark=%3Dsign&hello=g%C3%BCnther");
    expect(uri.queryValues()).toEqual({ "?uestion mark": "=sign", hello: "günther" });
  });
});

describe("when encoding a component", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.encodeComponent("günther", URI.CharacterClassesRegexps.UNRESERVED)).toBe(
      "g%C3%BCnther",
    );
  });

  it("should leave an unreserved character alone", () => {
    expect(URI.encodeComponent("simple-ascii_.~", URI.CharacterClassesRegexps.UNRESERVED)).toBe(
      "simple-ascii_.~",
    );
  });

  it("should accept a character class string", () => {
    expect(URI.encodeComponent("abc", "b-zB-Z0-9")).toBe("%61bc");
  });

  it("should return nil for nil", () => {
    expect(URI.encodeComponent(null)).toBeNull();
  });
});

describe("when unencoding a component", () => {
  it("should result in correct percent encoded sequence", () => {
    expect(URI.unencodeComponent("g%C3%BCnther")).toBe("günther");
  });

  it("should leave the given characters encoded", () => {
    expect(URI.unencodeComponent("%2F%2F", String, "/")).toBe("%2F%2F");
  });

  it("should return a URI when asked", () => {
    expect(String(URI.unencodeComponent("http%3A%2F%2Fexample.com%2F", URI))).toBe(
      "http://example.com/",
    );
  });
});

describe("when converting to a string", () => {
  it("should assemble every component", () => {
    uri = URI.parse("http://user:pass@example.com:8080/path?query=1#frag")!;
    expect(uri.toString()).toBe("http://user:pass@example.com:8080/path?query=1#frag");
  });

  it("should refuse an ambiguous path", () => {
    uri = new URI();
    uri.path = "acct:bob@sporkmonger.com";
    expect(() => uri.toString()).toThrow(URI.InvalidURIError);
  });
});
