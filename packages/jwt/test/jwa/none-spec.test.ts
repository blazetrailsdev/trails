import { describe, expect, it } from "vitest";
import { None } from "../../lib/jwa/none.js";

describe("JWT::JWA::None", () => {
  const subject = new None();

  describe("#sign", () => {
    it("returns an empty string", () => {
      expect(subject.sign("data", "key")).toBe("");
    });
  });

  describe("#verify", () => {
    it("returns true", () => {
      expect(subject.verify("data", "signature", "key")).toBe(true);
    });
  });
});
