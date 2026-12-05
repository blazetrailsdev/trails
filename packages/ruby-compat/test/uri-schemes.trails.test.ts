import { describe, expect, it } from "vitest";
import {
  FTP,
  File,
  InvalidComponentError,
  InvalidURIError,
  LDAP,
  LDAPS,
  MailTo,
  URI,
  WS,
  WSS,
} from "../lib/uri.js";

describe("URI::TestFTP", () => {
  it("test_parse", () => {
    const url = URI.parse("ftp://user:pass@host.com/abc/def") as FTP;
    expect(url).toBeInstanceOf(FTP);
    expect([url.scheme, url.userinfo, url.host, url.port, url.path, url.opaque]).toEqual([
      "ftp",
      "user:pass",
      "host.com",
      21,
      "abc/def",
      null,
    ]);
  });

  it("test_paths", () => {
    expect(URI.parse("ftp://ftp.example.com//foo/bar/file.ext").path).toBe("/foo/bar/file.ext");
    expect(URI.parse("ftp://ftp.example.com/%2Ffoo/bar/file.ext").path).toBe("/foo/bar/file.ext");
    const typed = URI.parse("ftp://x/y;type=a") as FTP;
    expect([typed.path, typed.typecode, typed.toString()]).toEqual(["y", "a", "ftp://x/y;type=a"]);
  });

  it("test_parse_invalid", () => {
    expect(() => URI.parse("ftp:example")).toThrow(InvalidURIError);
  });
});

describe("URI::TestLDAP", () => {
  it("test_parse", () => {
    const url = "ldap://ldap.jaist.ac.jp/o=JAIST,c=JP?sn?base?(sn=ttate*)";
    const u = URI.parse(url) as LDAP;
    expect(u).toBeInstanceOf(LDAP);
    expect(u.toString()).toBe(url);
    expect([u.dn, u.attributes, u.scope, u.filter, u.extensions]).toEqual([
      "o=JAIST,c=JP",
      "sn",
      "base",
      "(sn=ttate*)",
      null,
    ]);
    u.scope = LDAP.SCOPE_SUB;
    u.attributes = "sn,cn,mail";
    expect(u.toString()).toBe("ldap://ldap.jaist.ac.jp/o=JAIST,c=JP?sn,cn,mail?sub?(sn=ttate*)");
    expect(URI.parse("ldaps://h/").port).toBe(636);
    expect(URI.parse("ldaps://h/")).toBeInstanceOf(LDAPS);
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

  it("test_check_to", () => {
    const u = URI.parse("mailto:joe@example.com?subject=Ruby") as MailTo;
    expect([u.to, u.headers, u.toString()]).toEqual([
      "joe@example.com",
      [["subject", "Ruby"]],
      "mailto:joe@example.com?subject=Ruby",
    ]);
    expect(() => (u.to = "#1@mail.com")).toThrow(InvalidComponentError);
    expect(() => (u.to = "@invalid.email")).toThrow(InvalidComponentError);
  });
});

describe("URI::TestFile", () => {
  it("test_parse", () => {
    let u = URI.parse("file://localhost:30/file");
    expect(u).toBeInstanceOf(File);
    expect([u.host, u.port, u.path, u.toString()]).toEqual(["", null, "/file", "file:///file"]);
    u = URI.parse("file://foo:pass@example.com/file");
    expect([u.path, u.user]).toEqual(["/file", null]);
  });
});

describe("URI::TestWS", () => {
  it("test_parse", () => {
    const u = URI.parse("ws://a") as WS;
    expect(u).toBeInstanceOf(WS);
    expect([u.scheme, u.userinfo, u.host, u.port, u.path]).toEqual(["ws", null, "a", 80, ""]);
  });

  it("test_request_uri", () => {
    expect((URI.parse("ws://a.b.c?abc=def") as WS).requestUri()).toBe("/?abc=def");
    expect((URI.parse("ws:foo") as WS).requestUri()).toBeNull();
    expect(URI.parse("wss://a").port).toBe(443);
    expect(URI.parse("wss://a")).toBeInstanceOf(WSS);
  });
});

describe("URI::Generic#set_port", () => {
  it("reads a bignum port with to_i", () => {
    expect(URI.parse("http://h:99999999999999999999/").port).toBe(99999999999999999999n);
  });
});
