import { describe, expect, it } from "vitest";
import { Crit } from "../../lib/claims/crit.js";
import { InvalidCritError } from "../../lib/error.js";

describe("JWT::Claims::Crit", () => {
  const verifyBang = (header: unknown, expectedCrits: unknown = []) =>
    new Crit({ expectedCrits }).verifyBang({ context: { header } });

  describe("when header is missing", () => {
    it("raises JWT::InvalidCritError", () => {
      expect(() => verifyBang({})).toThrow(new InvalidCritError("Crit header missing"));
    });
  });

  describe("when header is not an array", () => {
    it("raises JWT::InvalidCritError", () => {
      expect(() => verifyBang({ crit: "not_an_array" })).toThrow(
        new InvalidCritError("Crit header should be an array"),
      );
    });
  });

  describe("when header is an array and not containing the expected value", () => {
    it("raises an InvalidCritError", () => {
      expect(() => verifyBang({ crit: ["crit1"] }, ["crit2"])).toThrow(
        new InvalidCritError("Crit header missing expected values: crit2"),
      );
    });
  });

  describe("when header is an array containing exactly the expected values", () => {
    it("does not raise an error", () => {
      expect(verifyBang({ crit: ["crit1", "crit2"] }, ["crit1", "crit2"])).toBe(null);
    });
  });

  describe("when header is an array containing at least the expected values", () => {
    it("does not raise an error", () => {
      expect(verifyBang({ crit: ["crit1", "crit2", "crit3"] }, ["crit1", "crit2"])).toBe(null);
    });
  });
});
