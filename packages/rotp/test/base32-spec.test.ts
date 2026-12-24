import { describe, expect, it } from "vitest";
import { ROTP } from "../lib/rotp.js";
import { hex, hexToBin } from "./spec-helper.js";

describe("ROTP::Base32", () => {
  describe(".random", () => {
    describe("without arguments", () => {
      const base32 = ROTP.Base32.random();

      it("is 20 bytes (160 bits) long (resulting in a 32 character base32 code)", () => {
        expect(ROTP.Base32.decode(base32).length).toBe(20);
        expect(base32.length).toBe(32);
      });

      it("is base32 charset", () => {
        expect(base32).toMatch(/^[A-Z2-7]+$/);
      });
    });

    describe("with arguments", () => {
      const base32 = ROTP.Base32.random(48);

      it("returns the appropriate byte length code", () => {
        expect(ROTP.Base32.decode(base32).length).toBe(48);
      });
    });

    describe("alias to older random_base32", () => {
      const base32 = ROTP.Base32.randomBase32(36);

      it("is base32 charset", () => {
        expect(base32.length).toBe(36);
        expect(ROTP.Base32.decode(base32).length).toBe(22);
      });
    });
  });

  describe(".decode", () => {
    describe("corrupt input data", () => {
      it("raises a sane error", () => {
        expect(() => ROTP.Base32.decode("4BCDEFG234BCDEF1")).toThrow(
          new ROTP.Base32.Base32Error("Invalid Base32 Character - '1'"),
        );
      });
    });

    describe("valid input data", () => {
      it("correctly decodes a string", () => {
        expect(hex(ROTP.Base32.decode("2EB7C66WC5TSO"))).toBe("d103f17bd6176727");
        expect(hex(ROTP.Base32.decode("Y6Y5ZCAC7NABCHSJ"))).toBe("c7b1dc8802fb40111e49");
      });

      it("correctly decode strings with trailing bits (not a multiple of 8)", () => {
        expect(hex(ROTP.Base32.decode("YVT6Z2XF4BQJNBMTD7M6QBQCEM"))).toBe(
          "c567eceae5e0609685931fd9e8060223",
        );

        expect(hex(ROTP.Base32.decode("5GGZQB3WN6LD7V3L5HPDYTQUANEQ"))).toBe(
          "e98d9807766f963fd76be9de3c4e140349",
        );
      });

      describe("with padding", () => {
        it("correctly decodes a string", () => {
          expect(hex(ROTP.Base32.decode("234A==="))).toBe("d6f8");
        });
      });
    });
  });

  describe(".encode", () => {
    describe("encode input data", () => {
      it("correctly encodes data", () => {
        expect(ROTP.Base32.encode(hexToBin("3c204da94294ff82103ee34e96f74b48"))).toBe(
          "HQQE3KKCST7YEEB64NHJN52LJA",
        );
      });
    });
  });
});
