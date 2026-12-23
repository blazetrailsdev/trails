import type {} from "@blazetrails/vitest-matchers";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OAuth2 } from "../lib/oauth2.js";

const { Authenticator } = OAuth2;

describe("OAuth2::Authenticator", () => {
  const authenticator = ({
    clientId = "foo",
    clientSecret = "bar",
    mode = "undefined",
  }: { clientId?: string | null; clientSecret?: string | null; mode?: string } = {}) =>
    new Authenticator(clientId, clientSecret, mode);

  it("raises NotImplementedError for unknown authentication mode", () => {
    expect(() => authenticator().apply({})).toThrow(NotImplementedError);
  });

  describe("#apply", () => {
    describe("with parameter-based authentication", () => {
      const mode = "requestBody";

      it("adds client_id and client_secret to params", () => {
        const output = authenticator({ mode }).apply({});
        expect(output).toEqual({ client_id: "foo", client_secret: "bar" });
      });

      describe("when client_id nil", () => {
        it("ignores client_id, but adds client_secret to params", () => {
          const output = authenticator({ mode, clientId: null }).apply({});
          expect(output).toEqual({ client_secret: "bar" });
        });
      });

      it("does not overwrite existing credentials", () => {
        const input = { client_secret: "s3cr3t" };
        const output = authenticator({ mode }).apply(input);
        expect(output).toEqual({ client_id: "foo", client_secret: "s3cr3t" });
      });

      it("preserves other parameters", () => {
        const input = { state: "42", headers: { A: "b" } };
        const output = authenticator({ mode }).apply(input);
        expect(output).toEqual({
          client_id: "foo",
          client_secret: "bar",
          state: "42",
          headers: { A: "b" },
        });
      });

      describe("with nil secret", () => {
        it("does not set nil client_secret", () => {
          const output = authenticator({ mode, clientSecret: null }).apply({});
          expect(output).toEqual({ client_id: "foo" });
        });
      });

      describe("with tls client authentication", () => {
        it("does not add client_secret", () => {
          const output = authenticator({ mode: "tlsClientAuth" }).apply({});
          expect(output).toEqual({ client_id: "foo" });
        });
      });

      describe("with private key jwt authentication", () => {
        it("does not include client_id or client_secret", () => {
          const output = authenticator({ mode: "privateKeyJwt" }).apply({});
          expect(output).toEqual({});
        });
      });
    });

    describe("with tls_client_auth", () => {
      const mode = "tlsClientAuth";

      describe("when client_id present", () => {
        it("adds client_id to params", () => {
          const output = authenticator({ mode, clientId: "foobar" }).apply({});
          expect(output).toEqual({ client_id: "foobar" });
        });
      });

      describe("when client_id nil", () => {
        it("ignores client_id for params", () => {
          const output = authenticator({ mode, clientId: null }).apply({});
          expect(output).toEqual({});
        });
      });
    });

    describe("with Basic authentication", () => {
      const mode = "basicAuth";
      const header = `Basic ${Base64.strictEncode64("foo:bar")}`;

      it("encodes credentials in headers", () => {
        const output = authenticator({ mode }).apply({});
        expect(output).toEqual({ headers: { Authorization: header } });
      });

      it("does not overwrite existing credentials", () => {
        const input = { headers: { Authorization: "Bearer abc123" } };
        const output = authenticator({ mode }).apply(input);
        expect(output).toEqual({ headers: { Authorization: "Bearer abc123" } });
      });

      it("does not overwrite existing params or headers", () => {
        const input = { state: "42", headers: { A: "b" } };
        const output = authenticator({ mode }).apply(input);
        expect(output).toEqual({ state: "42", headers: { A: "b", Authorization: header } });
      });
    });
  });

  describe("#inspect", () => {
    it("filters secret by default", () => {
      expect(Authenticator.filteredAttributeNames()).toContain("secret");
    });

    it("filters out the @secret value", () => {
      expect(authenticator().inspect()).toContain("@secret=[FILTERED]");
    });

    describe("when filter is changed", () => {
      let originalFilter: string[];

      beforeEach(() => {
        originalFilter = Authenticator.filteredAttributeNames();
        Authenticator.filteredAttributes("vanilla");
      });

      afterEach(() => {
        Authenticator.filteredAttributes(...originalFilter);
      });

      it("changes the filter", () => {
        expect(Authenticator.filteredAttributeNames()).toEqual(["vanilla"]);
      });

      it("does not filter out the @secret value", () => {
        expect(authenticator().inspect()).toContain('@secret="bar"');
      });
    });

    describe("when filter is empty", () => {
      let originalFilter: string[];

      beforeEach(() => {
        originalFilter = Authenticator.filteredAttributeNames();
        Authenticator.filteredAttributes();
      });

      afterEach(() => {
        Authenticator.filteredAttributes(...originalFilter);
      });

      it("changes the filter", () => {
        expect(Authenticator.filteredAttributeNames()).toBeEmpty();
      });

      it("does not filter out the @secret value", () => {
        expect(authenticator().inspect()).toContain('@secret="bar"');
      });
    });

    describe("when config changes after initialization", () => {
      let originalFilteredLabel: unknown;
      let subject: InstanceType<typeof Authenticator>;

      beforeEach(() => {
        originalFilteredLabel = OAuth2.config().get("filteredLabel");
        subject = authenticator();
        OAuth2.config().set("filteredLabel", "[REDACTED]");
      });

      afterEach(() => {
        OAuth2.config().set("filteredLabel", originalFilteredLabel);
      });

      it("keeps using the initialized filter label", () => {
        expect(subject.inspect()).toContain("@secret=[FILTERED]");
        expect(subject.inspect()).not.toContain("@secret=[REDACTED]");
      });
    });
  });
});
