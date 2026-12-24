import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { ROTP } from "../lib/rotp.js";
import { queryParamsFor } from "./spec-helper.js";

describe("ROTP::HOTP", () => {
  const counter = 1234;
  const token = "161024";
  const hotp = new ROTP.HOTP("a".repeat(32));

  describe("#at", () => {
    describe("only the counter as argument", () => {
      it("generates a string OTP", () => {
        expect(hotp.at(counter)).toBe("161024");
      });
    });

    describe("invalid counter", () => {
      it("raises an error", () => {
        expect(() => hotp.at(-123_456)).toThrow(ArgumentError);
      });
    });

    describe("RFC compatibility", () => {
      const hotp = new ROTP.HOTP("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");

      it("matches the RFC documentation examples", () => {
        expect(hotp.at(0)).toBe("755224");
        expect(hotp.at(1)).toBe("287082");
        expect(hotp.at(2)).toBe("359152");
        expect(hotp.at(3)).toBe("969429");
        expect(hotp.at(4)).toBe("338314");
        expect(hotp.at(5)).toBe("254676");
        expect(hotp.at(6)).toBe("287922");
        expect(hotp.at(7)).toBe("162583");
        expect(hotp.at(8)).toBe("399871");
        expect(hotp.at(9)).toBe("520489");
      });
    });
  });

  describe("#verify", () => {
    describe("numeric token", () => {
      const token = 161_024 as unknown as string;

      it("raises an error", () => {
        expect(() => hotp.verify(token, counter)).toThrow(ArgumentError);
      });
    });

    describe("string token", () => {
      it("is true", () => {
        expect(hotp.verify(token, counter)).toBeTruthy();
      });
    });

    describe("RFC compatibility", () => {
      const hotp = new ROTP.HOTP("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
      const token = "520489";

      it("verifies and does not allow reuse", () => {
        expect(hotp.verify(token, 9)).toBeTruthy();
        expect(hotp.verify(token, 10)).toBeFalsy();
      });
    });

    describe("with retries", () => {
      describe("counter outside than retries", () => {
        const counter = 1223;
        const retries = 10;

        it("is false", () => {
          expect(hotp.verify(token, counter, { retries })).toBeFalsy();
        });
      });

      describe("counter exactly in retry range", () => {
        const counter = 1224;
        const retries = 10;

        it("is true", () => {
          expect(hotp.verify(token, counter, { retries })).toBe(1234);
        });
      });

      describe("counter in retry range", () => {
        const counter = 1224;
        const retries = 11;

        it("is true", () => {
          expect(hotp.verify(token, counter, { retries })).toBe(1234);
        });
      });

      describe("counter ahead of token", () => {
        const counter = 1235;
        const retries = 3;

        it("is false", () => {
          expect(hotp.verify(token, counter, { retries })).toBeFalsy();
        });
      });
    });
  });

  describe("#provisioning_uri", () => {
    const hotp = new ROTP.HOTP("a".repeat(32), { name: "m@mdp.im" });

    it("created from the otp instance data", () => {
      expect(hotp.provisioningUri()).toBe(
        "otpauth://hotp/m%40mdp.im?secret=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&counter=0",
      );
    });

    it("allow passing a name to override the OTP name", () => {
      expect(hotp.provisioningUri("mark@percival")).toBe(
        "otpauth://hotp/mark%40percival?secret=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&counter=0",
      );
    });

    it("also accepts a custom counter value", () => {
      expect(hotp.provisioningUri("mark@percival", 17)).toBe(
        "otpauth://hotp/mark%40percival?secret=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&counter=17",
      );
    });

    describe("with non-standard provisioning_params", () => {
      const hotp = new ROTP.HOTP("a".repeat(32), {
        digits: 8,
        provisioningParams: { image: "https://example.com/icon.png" },
      });
      const uri = hotp.provisioningUri("mark@percival");
      const params = queryParamsFor(uri);

      it("includes the issuer as parameter", () => {
        expect(params["image"][0]).toBe("https://example.com/icon.png");
      });
    });

    describe("with an issuer", () => {
      const hotp = new ROTP.HOTP("a".repeat(32), { name: "m@mdp.im", issuer: "Example.com" });

      it("created from the otp instance data", () => {
        expect(hotp.provisioningUri()).toBe(
          "otpauth://hotp/Example.com:m%40mdp.im?secret=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&issuer=Example.com&counter=0",
        );
      });

      it("allow passing a name to override the OTP name", () => {
        expect(hotp.provisioningUri("mark@percival")).toBe(
          "otpauth://hotp/Example.com:mark%40percival?secret=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&issuer=Example.com&counter=0",
        );
      });
    });
  });
});
