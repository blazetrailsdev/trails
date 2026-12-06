import { afterEach, describe, expect, it, vi } from "vitest";
import { IssuedAt } from "../../lib/claims/issued-at.js";
import { InvalidIatError } from "../../lib/error.js";

describe("JWT::Claims::IssuedAt", () => {
  const verifyBang = (payload: unknown, options: { leeway?: number } = {}) =>
    new IssuedAt(options).verifyBang({ context: { payload } });
  const stubNow = (seconds: number) => {
    vi.useFakeTimers();
    vi.setSystemTime(seconds * 1000);
  };

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("when iat is now", () => {
    it("passes validation", () => {
      expect(() => verifyBang({ iat: Date.now() / 1000 })).not.toThrow();
    });
  });

  describe("when iat is now as a integer", () => {
    it("passes validation", () => {
      expect(() => verifyBang({ iat: Math.floor(Date.now() / 1000) })).not.toThrow();
    });
  });

  describe("when the issuer clock is ahead of the verifier clock", () => {
    it("fails validation", () => {
      stubNow(1_609_459_200.5);
      expect(() => verifyBang({ iat: 1_609_459_201 })).toThrow(InvalidIatError);
    });

    describe("when a leeway covering the drift is given", () => {
      it("passes validation", () => {
        stubNow(1_609_459_200.5);
        expect(() => verifyBang({ iat: 1_609_459_201 }, { leeway: 1 })).not.toThrow();
      });
    });

    describe("when a leeway smaller than the drift is given", () => {
      it("fails validation", () => {
        stubNow(1_609_459_200.5);
        expect(() => verifyBang({ iat: 1_609_459_260 }, { leeway: 1 })).toThrow(InvalidIatError);
      });
    });
  });

  describe("when iat is at the boundary of the allowed drift", () => {
    describe("when no leeway is given", () => {
      describe("when iat is exactly now", () => {
        it("passes validation", () => {
          stubNow(1_609_459_200);
          expect(() => verifyBang({ iat: 1_609_459_200 })).not.toThrow();
        });
      });

      describe("when iat is one second after now", () => {
        it("fails validation", () => {
          stubNow(1_609_459_200);
          expect(() => verifyBang({ iat: 1_609_459_201 })).toThrow(InvalidIatError);
        });
      });
    });

    describe("when a leeway is given", () => {
      describe("when iat is exactly at the end of the leeway window", () => {
        it("passes validation", () => {
          stubNow(1_609_459_200);
          expect(() => verifyBang({ iat: 1_609_459_230 }, { leeway: 30 })).not.toThrow();
        });
      });

      describe("when iat is one second past the leeway window", () => {
        it("fails validation", () => {
          stubNow(1_609_459_200);
          expect(() => verifyBang({ iat: 1_609_459_231 }, { leeway: 30 })).toThrow(InvalidIatError);
        });
      });
    });
  });

  describe("when iat is positive infinity", () => {
    it("fails validation", () => {
      expect(() => verifyBang({ iat: Infinity })).toThrow(InvalidIatError);
    });
  });

  describe("when iat is not a number", () => {
    it("fails validation", () => {
      expect(() => verifyBang({ iat: "not_a_number" })).toThrow(InvalidIatError);
    });
  });

  describe("when iat is in the future", () => {
    it("fails validation", () => {
      expect(() => verifyBang({ iat: Date.now() / 1000 + 120.0 })).toThrow(InvalidIatError);
    });
  });

  describe("when payload is a string containing iat", () => {
    it("passes validation", () => {
      expect(() => verifyBang("beautyexperts_nbf_iat")).not.toThrow();
    });
  });
});
