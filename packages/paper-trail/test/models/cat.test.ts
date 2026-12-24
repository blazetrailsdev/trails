import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { Cat } from "../dummy-app/app/models.js";

describe("Cat", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("#descends_from_active_record?", () => {
    it("returns false, meaning that Cat is an STI subclass", () => {
      expect(Cat.isDescendsFromActiveRecord()).toBe(false);
    });
  });
});
