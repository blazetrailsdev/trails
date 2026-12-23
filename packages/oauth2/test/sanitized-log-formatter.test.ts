import { Hash } from "@blazetrails/ruby-compat/hash";
import { kernelURI as URI } from "@blazetrails/ruby-compat/uri";
import { beforeEach, describe, expect, it } from "vitest";
import { Env, Headers } from "../lib/connection.js";
import { OAuth2 } from "../lib/oauth2.js";

type Privates = { _codeContext: boolean; isAuthorizationCodeRequest(env: Env): boolean };

describe("OAuth2::SanitizedLogFormatter", () => {
  let formatter: InstanceType<typeof OAuth2.SanitizedLogFormatter>;

  beforeEach(() => {
    formatter = new OAuth2.SanitizedLogFormatter({ logger: {}, options: {} });
  });

  const dump = (body: unknown, { codeContext = false } = {}): string => {
    (formatter as unknown as Privates)._codeContext = codeContext;
    return formatter.dumpBody(body);
  };

  describe("#dump_body with Hash bodies", () => {
    it("redacts filtered keys at any depth", () => {
      const rendered = dump({
        client: { client_secret: "shhh", name: "ok" },
        grant_type: "refresh_token",
      });

      expect(rendered).not.toContain("shhh");
      expect(rendered).toContain("ok");
    });

    it("matches keys case-insensitively", () => {
      expect(dump({ Client_Secret: "shhh" })).not.toContain("shhh");
    });

    it("redacts the authorization code only in authorization_code context", () => {
      const inContext = dump({ grant_type: "authorization_code", code: "secret-code", note: "ok" });
      expect(inContext).not.toContain("secret-code");
      expect(inContext).toContain("ok");

      const outOfContext = dump({ code: "error-123", note: "ok" });
      expect(outOfContext).toContain("error-123");
    });

    it("survives cyclic structures", () => {
      const cyclic = new Hash<string, unknown>();
      cyclic.set("self", cyclic);
      cyclic.set("client_secret", "shhh");

      const rendered = dump(cyclic);
      expect(rendered).not.toContain("shhh");
    });
  });

  describe("#dump_body with Array bodies", () => {
    it("redacts filtered keys in form-pair arrays", () => {
      const rendered = dump([
        ["grant_type", "authorization_code"],
        ["client_secret", "shhh"],
      ]);

      expect(rendered).not.toContain("shhh");
      expect(rendered).toContain("authorization_code");
    });

    it("redacts code in pair arrays within authorization_code context", () => {
      const rendered = dump([
        ["grant_type", "authorization_code"],
        ["code", "secret-code"],
      ]);
      expect(rendered).not.toContain("secret-code");
    });

    it("redacts filtered keys in arrays of hashes", () => {
      const rendered = dump([{ access_token: "abc123" }]);
      expect(rendered).not.toContain("abc123");
    });
  });

  describe("#dump_body with String bodies", () => {
    it("redacts code in form-encoded strings only in authorization_code context", () => {
      const inContext = dump("grant_type=authorization_code&code=secret-code", {
        codeContext: true,
      });
      expect(inContext).not.toContain("secret-code");

      const outOfContext = dump("code=error-123", { codeContext: false });
      expect(outOfContext).toContain("error-123");
    });

    it("redacts code in JSON strings in authorization_code context", () => {
      const rendered = dump('{"grant_type":"authorization_code","code":"secret-code"}', {
        codeContext: true,
      });
      expect(rendered).not.toContain("secret-code");
    });

    it("does not raise on invalid UTF-8", () => {
      const body = Uint8Array.from([
        ...new TextEncoder().encode("grant_type=authorization_code&code=secret"),
        0xff,
      ]);
      const rendered = dump(body, { codeContext: true });
      expect(rendered).not.toContain("secret");
    });

    it("passes non-structured bodies through unchanged outside context", () => {
      expect(dump("plain text")).toContain("plain text");
    });
  });

  describe("authorization_code context detection", () => {
    const isDetected = ({ url, body = null }: { url: string; body?: unknown }): boolean => {
      const env = new Env("post", URI(url), body, new Headers(), {});
      return (formatter as unknown as Privates).isAuthorizationCodeRequest(env);
    };

    it("detects from the URL query", () => {
      expect(isDetected({ url: "https://x.test/t?grant_type=authorization_code&code=abc" })).toBe(
        true,
      );
    });

    it("detects from a form-encoded string body", () => {
      expect(
        isDetected({ url: "https://x.test/t", body: "grant_type=authorization_code&code=abc" }),
      ).toBe(true);
    });

    it("detects from a JSON string body with an escaped grant key", () => {
      expect(
        isDetected({
          url: "https://x.test/t",
          body: '{"grant _type":"authorization_code","code":"abc"}'.replaceAll(
            "grant _type",
            "grant_type",
          ),
        }),
      ).toBe(true);
    });

    it("detects from a Hash body", () => {
      expect(
        isDetected({ url: "https://x.test/t", body: { grant_type: "authorization_code" } }),
      ).toBe(true);
    });

    it("detects from a pair-array body", () => {
      expect(
        isDetected({ url: "https://x.test/t", body: [["grant_type", "authorization_code"]] }),
      ).toBe(true);
    });

    it("does not trigger for other grants", () => {
      expect(isDetected({ url: "https://x.test/t?grant_type=client_credentials" })).toBe(false);
      expect(isDetected({ url: "https://x.test/t", body: { grant_type: "password" } })).toBe(false);
    });
  });
});
