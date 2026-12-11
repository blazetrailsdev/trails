import { TypeError } from "@blazetrails/ruby-compat/type-error";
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

describe("when unencoding a component", () => {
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

describe("when encoding a bogus object", () => {
  it("should raise a TypeError", () => {
    expect(() => {
      URI.encodeComponent("günther", {} as never);
    }).toThrow(TypeError);
  });

  it("should raise a TypeError", () => {
    expect(() => {
      URI.encodeComponent({});
    }).toThrow(TypeError);
  });
});

describe("when a setter is given an object that answers only toStr", () => {
  const str = (s: string) => ({ toStr: () => s }) as unknown as string;

  it("stores the object's string", () => {
    uri = URI.parse("ftp://x/")!;
    uri.scheme = str("http");
    uri.authority = str("user:pass@example.com:8080");
    uri.path = str("/a");
    uri.query = str("q=1");
    uri.fragment = str("f");
    expect(uri.toString()).toBe("http://user:pass@example.com:8080/a?q=1#f");
    uri.userinfo = str("u:p");
    uri.host = str("example.org");
    uri.port = str("81");
    expect(uri.toString()).toBe("http://u:p@example.org:81/a?q=1#f");
    uri.user = str("v");
    uri.password = str("w");
    expect(uri.userinfo).toBe("v:w");
  });
});
