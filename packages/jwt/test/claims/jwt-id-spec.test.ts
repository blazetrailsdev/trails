import { rbInspect } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import { JwtId } from "../../lib/claims/jwt-id.js";
import { InvalidJtiError } from "../../lib/error.js";

describe("JWT::Claims::JwtId", () => {
  const jti = "some-random-uuid-or-whatever";
  const verifyBang = (payload: unknown = { jti }, validator: unknown = null) =>
    new JwtId({ validator }).verifyBang({ context: { payload } });

  describe("when payload contains a jti", () => {
    it("passes validation", () => {
      verifyBang();
    });
  });

  describe("when payload is missing a jti", () => {
    it("raises JWT::InvalidJtiError", () => {
      expect(() => verifyBang({})).toThrow(new InvalidJtiError("Missing jti"));
    });
  });

  describe("when payload is not a Hash", () => {
    const missingJti = new InvalidJtiError("Missing jti");
    for (const nonHashPayload of [["x"], 42, null, "jti"]) {
      describe(`when payload is ${rbInspect(nonHashPayload)}`, () => {
        it("raises JWT::InvalidJtiError", () => {
          expect(() => verifyBang(nonHashPayload)).toThrow(missingJti);
        });

        describe("when a validator taking the jti is given", () => {
          it("raises JWT::InvalidJtiError without calling the validator", () => {
            const validatorCalls: unknown[] = [];
            const validator = (givenJti: unknown) => validatorCalls.push(givenJti);
            expect(() => verifyBang(nonHashPayload, validator)).toThrow(missingJti);
            expect(validatorCalls).toHaveLength(0);
          });
        });

        describe("when a validator taking the jti and the payload is given", () => {
          it("raises JWT::InvalidJtiError without calling the validator", () => {
            const validatorCalls: unknown[] = [];
            const validator = (givenJti: unknown, givenPayload: unknown) =>
              validatorCalls.push([givenJti, givenPayload]);
            expect(() => verifyBang(nonHashPayload, validator)).toThrow(missingJti);
            expect(validatorCalls).toHaveLength(0);
          });
        });
      });
    }
  });

  describe("when payload contains a jti that is an empty string", () => {
    it("raises JWT::InvalidJtiError", () => {
      expect(() => verifyBang({ jti: "" })).toThrow(new InvalidJtiError("Missing jti"));
    });
  });

  describe("when payload contains a jti that is a blank string", () => {
    it("raises JWT::InvalidJtiError", () => {
      expect(() => verifyBang({ jti: "   " })).toThrow(new InvalidJtiError("Missing jti"));
    });
  });

  describe("when jti validator is a proc returning false", () => {
    it("raises JWT::InvalidJtiError", () => {
      expect(() => verifyBang({ jti }, (_jti: unknown) => false)).toThrow(
        new InvalidJtiError("Invalid jti"),
      );
    });
  });

  describe("when jti validator is a proc returning true", () => {
    it("passes validation", () => {
      verifyBang({ jti }, (_jti: unknown) => true);
    });
  });

  describe("when jti validator has 2 args", () => {
    it("passes validation", () => {
      verifyBang({ jti }, (_jti: unknown, _pl: unknown) => true);
    });

    it("the second arg is the payload", () => {
      const payload = { jti };
      let seen: unknown;
      new JwtId({
        validator: (_jti: unknown, pl: unknown) => {
          seen = pl;
          return true;
        },
      }).verifyBang({ context: { payload } });
      expect(seen).toEqual(payload);
    });
  });

  describe("when jti validator is an object that responds to call but not to arity", () => {
    const calls: unknown[][] = [];
    beforeEach(() => void (calls.length = 0));

    describe("when call takes the jti", () => {
      it("calls it with the jti", () => {
        const validator = new (class {
          call(jti: unknown) {
            return calls.push([jti]);
          }
        })();
        verifyBang({ jti }, validator);
        expect(calls).toEqual([[jti]]);
      });
    });

    describe("when call takes the jti and the payload", () => {
      it("calls it with the jti and the payload", () => {
        const validator = new (class {
          call(jti: unknown, payload: unknown) {
            return calls.push([jti, payload]);
          }
        })();
        verifyBang({ jti }, validator);
        expect(calls).toEqual([[jti, { jti }]]);
      });
    });
  });
});
