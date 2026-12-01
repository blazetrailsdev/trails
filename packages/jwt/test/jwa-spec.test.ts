import { describe, expect, it } from "vitest";
import { JWA } from "../lib/jwa.js";

describe("JWT::JWA", () => {
  describe(".resolve_and_sort", () => {
    const subject = (algorithms: string[], preferredAlgorithm: string): (string | null)[] =>
      JWA.resolveAndSort({ algorithms, preferredAlgorithm }).map((alg) => alg.alg);

    describe("when algorithms have the preferred last", () => {
      it("places the preferred algorithm first", () => {
        expect(subject(["HS256", "HS512", "RS512"], "RS512")).toEqual(["RS512", "HS256", "HS512"]);
      });
    });

    describe("when algorithms have the preferred in the middle", () => {
      it("places the preferred algorithm first", () => {
        expect(subject(["HS512", "HS256", "RS512"], "HS256")).toEqual(["HS256", "HS512", "RS512"]);
      });
    });
  });
});
