import { describe, expect, it } from "vitest";
import { NoMethodError } from "../lib/no-method-error.js";
import {
  FTP,
  File,
  Generic,
  HTTP,
  HTTPS,
  InvalidComponentError,
  InvalidURIError,
  LDAP,
  LDAPS,
  MailTo,
  URI,
  WS,
  WSS,
} from "../lib/uri.js";

const uriToAry = (uri: Generic) =>
  (uri.constructor as typeof Generic).COMPONENT.map(
    (c) => (uri as unknown as Record<string, unknown>)[c],
  );

describe("URI::TestFTP", () => {
  it("test_parse", () => {
    const url = URI.parse("ftp://user:pass@host.com/abc/def");
    expect(url).toBeInstanceOf(FTP);

    const exp = ["ftp", "user:pass", "host.com", FTP.defaultPort, "abc/def", null];
    const ary = [url.scheme, url.userinfo, url.host, url.port, url.path, url.opaque];
    expect(ary).toEqual(exp);

    expect(url.user).toBe("user");
    expect(url.password).toBe("pass");
  });

  it("test_parse_invalid", () => {
    expect(() => URI.parse("ftp:example")).toThrow(InvalidURIError);
  });

  it("test_paths", () => {
    let u = URI.parse("ftp://ftp.example.com/foo/bar/file.ext");
    expect(u.path === "foo/bar/file.ext").toBe(true);
    u = URI.parse("ftp://ftp.example.com//foo/bar/file.ext");
    expect(u.path === "/foo/bar/file.ext").toBe(true);
    u = URI.parse("ftp://ftp.example.com/%2Ffoo/bar/file.ext");
    expect(u.path === "/foo/bar/file.ext").toBe(true);
  });
});

describe("URI::TestLDAP", () => {
  it("test_parse", () => {
    const url = "ldap://ldap.jaist.ac.jp/o=JAIST,c=JP?sn?base?(sn=ttate*)";
    const u = URI.parse(url) as LDAP;
    expect(u).toBeInstanceOf(LDAP);
    expect(u.toString()).toBe(url);
    expect(u.dn).toBe("o=JAIST,c=JP");
    expect(u.attributes).toBe("sn");
    expect(u.scope).toBe("base");
    expect(u.filter).toBe("(sn=ttate*)");
    expect(u.extensions).toBeNull();

    u.scope = LDAP.SCOPE_SUB;
    u.attributes = "sn,cn,mail";
    expect(u.toString()).toBe("ldap://ldap.jaist.ac.jp/o=JAIST,c=JP?sn,cn,mail?sub?(sn=ttate*)");
    expect(u.dn).toBe("o=JAIST,c=JP");
    expect(u.attributes).toBe("sn,cn,mail");
    expect(u.scope).toBe("sub");
    expect(u.filter).toBe("(sn=ttate*)");
    expect(u.extensions).toBeNull();

    const P = LDAP.DEFAULT_PORT;
    const M = "o=University%20of%20Michigan,c=US";
    const table: Record<string, unknown[]> = {
      "ldap:///o=University%20of%20Michigan,c=US": ["ldap", "", P, M, null, null, null, null],
      "ldap://ldap.itd.umich.edu/o=University%20of%20Michigan,c=US": [
        "ldap",
        "ldap.itd.umich.edu",
        P,
        M,
        null,
        null,
        null,
        null,
      ],
      "ldap://ldap.itd.umich.edu/o=University%20of%20Michigan,c=US?postalAddress": [
        "ldap",
        "ldap.itd.umich.edu",
        P,
        M,
        "postalAddress",
        null,
        null,
        null,
      ],
      "ldap://host.com:6666/o=University%20of%20Michigan,c=US??sub?(cn=Babs%20Jensen)": [
        "ldap",
        "host.com",
        6666,
        M,
        null,
        "sub",
        "(cn=Babs%20Jensen)",
        null,
      ],
      "ldap://ldap.itd.umich.edu/c=GB?objectClass?one": [
        "ldap",
        "ldap.itd.umich.edu",
        P,
        "c=GB",
        "objectClass",
        "one",
        null,
        null,
      ],
      "ldap://ldap.question.com/o=Question%3f,c=US?mail": [
        "ldap",
        "ldap.question.com",
        P,
        "o=Question%3f,c=US",
        "mail",
        null,
        null,
        null,
      ],
      "ldap://ldap.netscape.com/o=Babsco,c=US??(int=%5c00%5c00%5c00%5c04)": [
        "ldap",
        "ldap.netscape.com",
        P,
        "o=Babsco,c=US",
        null,
        "(int=%5c00%5c00%5c00%5c04)",
        null,
        null,
      ],
      "ldap:///??sub??bindname=cn=Manager%2co=Foo": [
        "ldap",
        "",
        P,
        "",
        null,
        "sub",
        null,
        "bindname=cn=Manager%2co=Foo",
      ],
      "ldap:///??sub??!bindname=cn=Manager%2co=Foo": [
        "ldap",
        "",
        P,
        "",
        null,
        "sub",
        null,
        "!bindname=cn=Manager%2co=Foo",
      ],
    };
    for (const [url2, ary] of Object.entries(table)) {
      const u2 = URI.parse(url2);
      expect(uriToAry(u2)).toEqual(ary);
    }
  });

  it("test_parse_invalid_uri", () => {
    expect(() => URI.parse("ldap:https://example.com")).toThrow(InvalidURIError);
  });
});

describe("URI::TestMailTo", () => {
  it("test_initializer", () => {
    expect(
      () =>
        new MailTo(
          "mailto",
          "sdmitry:bla",
          "localhost",
          "2000",
          null,
          "joe@example.com",
          null,
          null,
          "subject=Ruby",
        ),
    ).toThrow(InvalidComponentError);
  });
});

describe("URI::TestFile", () => {
  it("test_parse", () => {
    let u = URI.parse("file://example.com/file");
    expect(u.path).toBe("/file");

    u = URI.parse("file://localhost/file");
    expect(u.path).toBe("/file");
    expect(u.toString()).toBe("file:///file");

    u = URI.parse("file://localhost:30/file");
    expect(u.host).toBe("");
    expect(u.port).toBeNull();
    expect(u.path).toBe("/file");
    expect(u.toString()).toBe("file:///file");

    u = URI.parse("file:///file");
    expect(u.path).toBe("/file");
    expect(u.toString()).toBe("file:///file");

    u = URI.parse("file:/file");
    expect(u.path).toBe("/file");
    expect(u.toString()).toBe("file:///file");

    u = URI.parse("file://foo:pass@example.com/file");
    expect(u.path).toBe("/file");
    expect(u.user).toBeNull();
    expect(u.password).toBeNull();

    u = URI.parse("file:///c:/path/to/file");
    expect(u.path).toBe("/c:/path/to/file");

    u = URI.parse("file:c:/path/to/file");
    expect(u.opaque).toBe("c:/path/to/file");
  });
});

describe("URI::TestWS", () => {
  it("test_parse", () => {
    const u = URI.parse("ws://a");
    expect(u).toBeInstanceOf(WS);
    expect(uriToAry(u)).toEqual(["ws", null, "a", HTTP.defaultPort, "", null]);
  });

  it("test_request_uri", () => {
    expect((URI.parse("ws://a.b.c/") as WS).requestUri()).toBe("/");
    expect((URI.parse("ws://a.b.c/?abc=def") as WS).requestUri()).toBe("/?abc=def");
    expect((URI.parse("ws://a.b.c") as WS).requestUri()).toBe("/");
    expect((URI.parse("ws://a.b.c?abc=def") as WS).requestUri()).toBe("/?abc=def");
    expect((URI.parse("ws:foo") as WS).requestUri()).toBeNull();
  });
});

describe("URI::TestWSS", () => {
  it("test_parse", () => {
    const u = URI.parse("wss://a");
    expect(u).toBeInstanceOf(WSS);
    expect(uriToAry(u)).toEqual(["wss", null, "a", HTTPS.defaultPort, "", null]);
  });
});

describe("URI scheme classes (trails)", () => {
  it("HTTP.build and WS.build fill in the scheme of the class", () => {
    const parts = { host: "www.example.com", path: "/foo/bar" };
    expect(HTTP.build(parts).toString()).toBe("http://www.example.com/foo/bar");
    expect(HTTPS.build(parts).toString()).toBe("https://www.example.com/foo/bar");
    expect(HTTPS.build(parts)).toBeInstanceOf(HTTPS);
    expect(WS.build(parts).toString()).toBe("ws://www.example.com/foo/bar");
    expect(
      HTTP.build([null, "www.example.com", null, "/path", "query", "fragment"]).toString(),
    ).toBe("http://www.example.com/path?query#fragment");
    expect(() => HTTP.build(["www.example.com"])).toThrow(
      "expected Array of or Hash of components of",
    );
  });

  it("MailTo#to= rejects an address that is not a uri-escaped addr-spec", () => {
    const u = URI.parse("mailto:joe@example.com?subject=Ruby") as MailTo;
    expect([u.to, u.headers, u.toString()]).toEqual([
      "joe@example.com",
      [["subject", "Ruby"]],
      "mailto:joe@example.com?subject=Ruby",
    ]);
    expect(() => (u.to = "#1@mail.com")).toThrow(InvalidComponentError);
    expect(() => (u.to = "@invalid.email")).toThrow(InvalidComponentError);
  });

  it("FTP round-trips a typecode", () => {
    const typed = URI.parse("ftp://x/y;type=a") as FTP;
    expect([typed.path, typed.typecode, typed.toString()]).toEqual(["y", "a", "ftp://x/y;type=a"]);
  });

  it("LDAPS defaults to port 636", () => {
    expect(URI.parse("ldaps://h/")).toBeInstanceOf(LDAPS);
    expect(URI.parse("ldaps://h/").port).toBe(636);
  });

  it("LDAP#build_path_query raises on a nil dn", () => {
    const u = URI.parse("ldap://h") as LDAP;
    expect(() => (u.scope = "sub")).toThrow(TypeError);
  });

  it("FTP#merge raises when the other URI has no typecode", () => {
    expect(() => URI.parse("ftp://x/y").merge(URI.parse("ftp://z/w"))).not.toThrow();
    const merge = () => URI.parse("ftp://x/y").merge("/w");
    expect(merge).toThrow(NoMethodError);
    expect(merge).toThrow("undefined method 'typecode' for an instance of String");
  });

  it("set_port reads a bignum port with to_i", () => {
    expect(URI.parse("http://h:99999999999999999999/").port).toBe(99999999999999999999n);
  });

  it("File is registered", () => {
    expect(URI.parse("file:///x")).toBeInstanceOf(File);
  });
});
