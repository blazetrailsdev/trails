import { Time } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROTP } from "../lib/rotp.js";
import { freeze, queryParamsFor } from "./spec-helper.js";

const TEST_TIME = Time.utc(2016, 9, 23, 9);
const TEST_TOKEN = "082630";
const TEST_SECRET = "JBSWY3DPEHPK3PXP";

describe("ROTP::TOTP", () => {
  const now = TEST_TIME;
  const token = TEST_TOKEN;
  const totp = new ROTP.TOTP(TEST_SECRET);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("#at", () => {
    it("is a string number", () => {
      expect(totp.at(now)).toBe(TEST_TOKEN);
    });

    describe("RFC compatibility", () => {
      const totp = new ROTP.TOTP("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");

      it("matches the RFC documentation examples", () => {
        expect(totp.at(1_111_111_111)).toBe("050471");
        expect(totp.at(1_234_567_890)).toBe("005924");
        expect(totp.at(2_000_000_000)).toBe("279037");
      });
    });
  });

  describe("#verify", () => {
    describe("numeric token", () => {
      const token = 82_630 as unknown as string;

      it("raises an error with an integer", () => {
        expect(() => totp.verify(token, { at: now })).toThrow(ArgumentError);
      });
    });

    describe("unpadded string token", () => {
      const token = "82630";

      it("fails to verify", () => {
        expect(totp.verify(token, { at: now })).toBeFalsy();
      });
    });

    describe("correctly padded string token", () => {
      it("verifies", () => {
        expect(totp.verify(token, { at: now })).toBeTruthy();
      });
    });

    describe("RFC compatibility", () => {
      const totp = new ROTP.TOTP("wrn3pqx5uqxqvnqr");

      describe("correct time based OTP", () => {
        beforeEach(() => {
          freeze(Time.at(1_297_553_958));
        });

        it("verifies", () => {
          expect(totp.verify("102705")).toBeTruthy();
        });
      });

      describe("wrong time based OTP", () => {
        beforeEach(() => {
          freeze(now);
        });

        it("fails to verify", () => {
          expect(totp.verify("102705")).toBeFalsy();
        });
      });
    });

    describe("invalidating reused tokens", () => {
      describe("passing in the `after` timestamp", () => {
        const after = totp.verify(TEST_TOKEN, { after: null, at: now });

        it("returns a timecode", () => {
          expect(after).toBeTypeOf("number");
          expect(after).toBeWithinDelta(now.toI(), 30);
        });

        describe("reusing same token", () => {
          it("is false", () => {
            expect(totp.verify(token, { after, at: now })).toBeFalsy();
          });
        });
      });
    });
  });

  function getTimecodes(at: Time, b: number, a: number): number[] {
    return totp["getTimecodes"](at, b, a);
  }

  describe("drifting timecodes", () => {
    it("should get timecodes behind", () => {
      expect(getTimecodes(TEST_TIME.plus(15), 15, 0)).toEqual([49_154_040]);
      expect(getTimecodes(TEST_TIME, 15, 0)).toEqual([49_154_039, 49_154_040]);
      expect(getTimecodes(TEST_TIME, 40, 0)).toEqual([49_154_038, 49_154_039, 49_154_040]);
      expect(getTimecodes(TEST_TIME, 90, 0)).toEqual([
        49_154_037, 49_154_038, 49_154_039, 49_154_040,
      ]);
    });

    it("should get timecodes ahead", () => {
      expect(getTimecodes(TEST_TIME, 0, 15)).toEqual([49_154_040]);
      expect(getTimecodes(TEST_TIME.plus(15), 0, 15)).toEqual([49_154_040, 49_154_041]);
      expect(getTimecodes(TEST_TIME, 0, 30)).toEqual([49_154_040, 49_154_041]);
      expect(getTimecodes(TEST_TIME, 0, 70)).toEqual([49_154_040, 49_154_041, 49_154_042]);
      expect(getTimecodes(TEST_TIME, 0, 90)).toEqual([
        49_154_040, 49_154_041, 49_154_042, 49_154_043,
      ]);
    });

    it("should get timecodes behind and ahead", () => {
      expect(getTimecodes(TEST_TIME, 30, 30)).toEqual([49_154_039, 49_154_040, 49_154_041]);
      expect(getTimecodes(TEST_TIME, 60, 60)).toEqual([
        49_154_038, 49_154_039, 49_154_040, 49_154_041, 49_154_042,
      ]);
    });
  });

  describe("#verify with drift", () => {
    describe("with an old OTP", () => {
      const token = totp.at(TEST_TIME.minus(30));
      const driftBehind = 15;

      it("inside of drift range", () => {
        expect(totp.verify(token, { driftBehind, at: now })).toBeTruthy();
      });

      describe("outside of drift range", () => {
        const now = TEST_TIME.plus(20);

        it("is nil", () => {
          expect(totp.verify(token, { driftBehind, at: now })).toBeNull();
        });
      });
    });

    describe("with a future OTP", () => {
      const token = totp.at(TEST_TIME.plus(30));
      const driftAhead = 15;

      it("outside of drift range", () => {
        expect(totp.verify(token, { driftAhead, at: now })).toBeFalsy();
      });

      describe("inside of drift range", () => {
        const now = TEST_TIME.plus(20);

        it("is true", () => {
          expect(totp.verify(token, { driftAhead, at: now })).toBeTruthy();
        });
      });
    });
  });

  describe("#verify with drift and prevent token reuse", () => {
    describe("with the `after` timestamp set", () => {
      describe("older token", () => {
        const token = totp.at(TEST_TIME.minus(30));
        const driftBehind = 15;

        it("is true", () => {
          const verification = totp.verify(token, { driftBehind, after: null, at: now });
          expect(verification).toBeTruthy();
          expect(verification).toBe((TEST_TIME.minus(30) as Time).toI());
        });

        describe("after it has been used", () => {
          const after = totp.verify(token, { after: null, at: now, driftBehind });

          it("is false", () => {
            expect(totp.verify(token, { driftBehind, after, at: now })).toBeFalsy();
          });
        });
      });

      describe("newer token", () => {
        const token = totp.at(TEST_TIME.plus(30));
        const driftAhead = 15;
        const now = TEST_TIME.plus(15);

        it("is true", () => {
          const verification = totp.verify(token, { driftAhead, after: null, at: now });
          expect(verification).toBeTruthy();
          expect(verification).toBe(TEST_TIME.plus(30).toI());
        });

        describe("after it has been used", () => {
          const after = totp.verify(token, { after: null, at: now, driftAhead });

          it("is false", () => {
            expect(totp.verify(token, { driftAhead, after, at: now })).toBeFalsy();
          });
        });
      });
    });
  });

  describe("#provisioning_uri", () => {
    describe("with a provided name on the TOTP instance", () => {
      const totp = new ROTP.TOTP(TEST_SECRET, { name: "m@mdp.im" });

      it("creates a provisioning uri from the OTP instance", () => {
        expect(totp.provisioningUri()).toBe("otpauth://totp/m%40mdp.im?secret=JBSWY3DPEHPK3PXP");
      });

      it("allow passing a name to override the OTP name", () => {
        expect(totp.provisioningUri("mark@percival")).toBe(
          "otpauth://totp/mark%40percival?secret=JBSWY3DPEHPK3PXP",
        );
      });
    });

    describe("with non-standard provisioning_params", () => {
      const totp = new ROTP.TOTP(TEST_SECRET, {
        provisioningParams: { image: "https://example.com/icon.png" },
      });
      const uri = totp.provisioningUri("mark@percival");
      const params = queryParamsFor(uri);

      it("includes the issuer as parameter", () => {
        expect(params["image"][0]).toBe("https://example.com/icon.png");
      });
    });

    describe("with an issuer", () => {
      const totp = new ROTP.TOTP(TEST_SECRET, { name: "m@mdp.im", issuer: "Example.com" });

      it("creates a provisioning uri from the OTP instance", () => {
        expect(totp.provisioningUri()).toBe(
          "otpauth://totp/Example.com:m%40mdp.im?secret=JBSWY3DPEHPK3PXP&issuer=Example.com",
        );
      });

      it("allow passing a name to override the OTP name", () => {
        expect(totp.provisioningUri("mark@percival")).toBe(
          "otpauth://totp/Example.com:mark%40percival?secret=JBSWY3DPEHPK3PXP&issuer=Example.com",
        );
      });
    });
  });

  describe("#now", () => {
    describe("Google Authenticator", () => {
      const totp = new ROTP.TOTP("wrn3pqx5uqxqvnqr");

      beforeEach(() => {
        freeze(Time.at(1_297_553_958));
      });

      it("matches the known output", () => {
        expect(totp.now()).toBe("102705");
      });
    });

    describe("Dropbox 26 char secret output", () => {
      const totp = new ROTP.TOTP("tjtpqea6a42l56g5eym73go2oa");

      beforeEach(() => {
        freeze(Time.at(1_378_762_454));
      });

      it("matches the known output", () => {
        expect(totp.now()).toBe("747864");
      });
    });
  });
});
