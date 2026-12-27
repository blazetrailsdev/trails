import { describe, expect, it } from "vitest";
import { Devtools } from "../../../lib/index.js";
import "../../test-helper.js";
import { withDevtoolsConfig } from "../../support/helper-module.js";

describe("InertiaRails::Devtools::Redaction", () => {
  it("drops a query with an undecodable key instead of persisting it raw", () => {
    expect(Devtools.Redaction.redactUrl("http://x/?to%zzken=secret")).toBe("http://x/?[REDACTED]");
    expect(Devtools.Redaction.redactUrl("http://x/?token=%zz")).toBe(
      "http://x/?token=%5BREDACTED%5D",
    );
  });

  it("hides fragments containing sensitive parameters, including hash-router queries", () => {
    [
      "access_token=secret&state=public",
      "/callback?access_token=secret",
      "user%5Btoken%5D=secret",
      "%61ccess_token=secret",
      "state=public;ACCESS_TOKEN=secret",
      "access_token=secret?opaque-tail",
    ].forEach((fragment) =>
      expect(Devtools.Redaction.redactUrl(`/callback#${fragment}`)).toBe("/callback#[REDACTED]"),
    );
    expect(
      Devtools.Redaction.redactUrl("/callback?token=query#state=public&access_token=fragment"),
    ).toBe("/callback?token=%5BREDACTED%5D#[REDACTED]");
  });

  it("applies the app parameter filters to fragments", () => {
    expect(Devtools.Redaction.redactUrl("/callback#ssn=private")).toBe("/callback#[REDACTED]");
  });

  it("preserves URLs without sensitive fragment parameters byte for byte", () => {
    ["/p#top", "/p?x=a+b#section", "/p#/route?q=a%20b&sort=-id", "/p#state=public", "/p?#"].forEach(
      (url) => expect(Devtools.Redaction.redactUrl(url)).toEqual(url),
    );
  });

  it("drops malformed URL parameters without retaining the fragment", () => {
    expect(Devtools.Redaction.redactUrl("/callback#to%zzken=secret")).toBe("/callback?[REDACTED]");
    expect(Devtools.Redaction.redactUrl("/callback#token=secret&to%zzken=value")).toBe(
      "/callback#[REDACTED]",
    );
    expect(Devtools.Redaction.redactUrl("/callback?to%zzken=value#access_token=secret")).toBe(
      "/callback?[REDACTED]",
    );
  });

  describe("with a dotted key", () => {
    withDevtoolsConfig({ redactKeys: ["token", "user.name"] });
    it("still redacts plain keys inside nested params", () => {
      expect(
        Devtools.Redaction.redactWithLogFilters({ user: { token: "x", name: "y", id: 1 } }),
      ).toEqual({ user: { token: "[REDACTED]", name: "[REDACTED]", id: 1 } });
    });
  });
});
