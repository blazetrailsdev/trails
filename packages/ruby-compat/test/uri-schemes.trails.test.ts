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

describe("URI scheme classes (vendor/ruby/v3.3.11/test/uri)", () => {
  it("test_ftp.rb test_parse and test_paths", () => {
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
    expect(URI.parse("ftp://ftp.example.com//foo/bar/file.ext").path).toBe("/foo/bar/file.ext");
    expect(URI.parse("ftp://ftp.example.com/%2Ffoo/bar/file.ext").path).toBe("/foo/bar/file.ext");
    const typed = URI.parse("ftp://x/y;type=a") as FTP;
    expect([typed.path, typed.typecode, typed.toString()]).toEqual(["y", "a", "ftp://x/y;type=a"]);
    expect(() => URI.parse("ftp:example")).toThrow(InvalidURIError);
  });

  it("test_ldap.rb test_parse", () => {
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
    expect(() => URI.parse("ldap:https://example.com")).toThrow(InvalidURIError);
  });

  it("test_mailto.rb test_initializer and test_check_to", () => {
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
    const u = URI.parse("mailto:joe@example.com?subject=Ruby") as MailTo;
    expect([u.to, u.headers, u.toString()]).toEqual([
      "joe@example.com",
      [["subject", "Ruby"]],
      "mailto:joe@example.com?subject=Ruby",
    ]);
    expect(() => (u.to = "#1@mail.com")).toThrow(InvalidComponentError);
    expect(() => (u.to = "@invalid.email")).toThrow(InvalidComponentError);
  });

  it("test_file.rb test_parse", () => {
    let u = URI.parse("file://localhost:30/file");
    expect(u).toBeInstanceOf(File);
    expect([u.host, u.port, u.path, u.toString()]).toEqual(["", null, "/file", "file:///file"]);
    u = URI.parse("file://foo:pass@example.com/file");
    expect([u.path, u.user]).toEqual(["/file", null]);
  });

  it("test_ws.rb test_parse and test_request_uri", () => {
    const u = URI.parse("ws://a") as WS;
    expect(u).toBeInstanceOf(WS);
    expect([u.scheme, u.userinfo, u.host, u.port, u.path]).toEqual(["ws", null, "a", 80, ""]);
    expect((URI.parse("ws://a.b.c?abc=def") as WS).requestUri()).toBe("/?abc=def");
    expect((URI.parse("ws:foo") as WS).requestUri()).toBeNull();
    expect(URI.parse("wss://a").port).toBe(443);
    expect(URI.parse("wss://a")).toBeInstanceOf(WSS);
  });

  it("generic.rb set_port reads a bignum port with to_i", () => {
    expect(URI.parse("http://h:99999999999999999999/").port).toBe(99999999999999999999n);
  });
});
