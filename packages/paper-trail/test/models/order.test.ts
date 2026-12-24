import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { Customer, Order } from "../dummy-app/app/models.js";

describe("Order", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("when the record destroyed", () => {
    it("creates a version record for association", async () => {
      const customer = await Customer.createBang();
      await Order.createBang({ customer });
      await Order.destroyAll();

      expect(await customer.versions.count()).toBe(3);
    });
  });
});
