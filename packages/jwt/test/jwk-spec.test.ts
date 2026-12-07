import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect, rbModName } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { JWKError } from "../lib/error.js";
import { JWK } from "../lib/jwk.js";
import { EC } from "../lib/jwk/ec.js";
import { HMAC } from "../lib/jwk/hmac.js";
import { RSA } from "../lib/jwk/rsa.js";

const testPkey = <T = unknown>(name: string): T =>
  OpenSSL.PKey.read(readFileSync(join(import.meta.dirname, "fixtures", "keys", name), "utf8")) as T;

describe("JWT::JWK", () => {
  const rsaKey = testPkey<InstanceType<typeof OpenSSL.PKey.RSA>>("rsa-2048-private.pem");
  const ecKey = testPkey("ec256k-private.pem");

  describe("#inspect", () => {
    it("shows only the public export for RSA and EC keys without changing private export", () => {
      for (const key of [rsaKey, ecKey]) {
        const jwk = JWK.new(key);
        const privateExport = jwk.export({ includePrivate: true });

        expect(jwk.inspect()).toBe(
          `#<${rbModName(jwk.constructor)} public_export=${rbInspect(jwk.export())}>`,
        );
        expect(jwk.inspect()).not.toInclude(privateExport.d);
        expect(jwk.export({ includePrivate: true })).toEqual(privateExport);
      }
    });

    it("does not expose an HMAC secret", () => {
      const jwk = JWK.new("private-test-secret");

      expect(jwk.inspect()).not.toInclude(
        "private-test-secret",
        jwk.export({ includePrivate: true }).k,
      );
      expect(jwk.inspect()).toInclude(jwk.kid());
    });
  });

  describe(".import", () => {
    const keypair = rsaKey.publicKey;
    const exportedKey = () => JWK.new(keypair).export();

    it("creates a ::JWT::JWK::RSA instance", () => {
      const params = exportedKey();
      const subject = JWK.import(params);
      expect(subject).toBeInstanceOf(RSA);
      expect(subject.export()).toEqual(params);
    });

    describe("when number is given", () => {
      it("raises an error", () => {
        expect(() => JWK.import(1234)).toThrow(new JWKError("Cannot create JWK from a Integer"));
      });
    });

    describe("parsed from JSON", () => {
      it("creates a ::JWT::JWK::RSA instance from JSON parsed JWK", () => {
        const params = exportedKey();
        const subject = JWK.import(params);
        expect(subject).toBeInstanceOf(RSA);
        expect(subject.export()).toEqual(params);
      });
    });

    describe("when keytype is not supported", () => {
      it("raises an error", () => {
        expect(() => JWK.import({ kty: "unsupported" })).toThrow(JWKError);
      });
    });

    describe("when keypair with defined kid is imported", () => {
      it("returns the predefined kid if jwt_data contains a kid", () => {
        const params = exportedKey();
        params.kid = "CUSTOM_KID";
        expect(JWK.import(params).export()).toEqual(params);
      });
    });

    describe("when a common JWK parameter is specified", () => {
      it("returns the defined common JWK parameter", () => {
        const params = exportedKey();
        params.use = "sig";
        expect(JWK.import(params).export()).toEqual(params);
      });
    });
  });

  describe(".new", () => {
    describe("when RSA key is given", () => {
      it("is expected to be a kind of JWT::JWK::RSA", () => {
        expect(JWK.new(rsaKey, null)).toBeInstanceOf(RSA);
      });
    });

    describe("when secret key is given", () => {
      it("is expected to be a kind of JWT::JWK::HMAC", () => {
        expect(JWK.new("secret-key", null)).toBeInstanceOf(HMAC);
      });
    });

    describe("when EC key is given", () => {
      it("is expected to be a kind of JWT::JWK::EC", () => {
        expect(JWK.new(ecKey, null)).toBeInstanceOf(EC);
      });
    });

    describe("when kid is given", () => {
      it("sets the kid", () => {
        expect(JWK.new(rsaKey, "CUSTOM_KID").kid()).toBe("CUSTOM_KID");
      });
    });

    describe("when a common parameter is given", () => {
      it("sets the common parameter", () => {
        expect(JWK.new(rsaKey, { use: "sig" }).get("use")).toBe("sig");
      });
    });
  });

  describe(".[]", () => {
    const subject = () => JWK.new(rsaKey, { use: "sig" });

    it("allows to read common parameters via the key-accessor", () => {
      expect(subject().get("use")).toBe("sig");
    });

    it("allows to set common parameters via the key-accessor", () => {
      const jwk = subject();
      jwk.set("use", "enc");
      expect(jwk.get("use")).toBe("enc");
    });

    it("rejects key parameters as keys via the key-accessor", () => {
      expect(() => subject().set("kty", "something")).toThrow(ArgumentError);
    });
  });
});
