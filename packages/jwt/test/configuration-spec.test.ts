import { describe, expect, it, vi } from "vitest";
import { JWT } from "../lib/jwt.js";

describe("JWT", () => {
  describe("JWT.configure", () => {
    it("yields the configuration", () => {
      const b = vi.fn();
      JWT.configure(b);
      expect(b).toHaveBeenCalledWith(JWT.configuration());
    });

    it("allows configuration to be changed via the block", () => {
      expect(JWT.configuration().decode.verifyExpiration).toBe(true);

      JWT.configure((config) => {
        config.decode.verifyExpiration = false;
      });

      expect(JWT.configuration().decode.verifyExpiration).toBe(false);
    });
  });
});
