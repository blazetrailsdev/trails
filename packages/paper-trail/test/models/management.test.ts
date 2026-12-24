import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { Customer, Management } from "../dummy-app/app/models.js";

describe("Management", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  it("utilises the base_class for STI classes having no type column", async () => {
    await Management.loadSchema();
    expect(Management.inheritanceColumn).toBe("type");
    expect(Management.columns().map((column) => column.name)).not.toContain("type");

    const customer1 = await Customer.create({ name: "Cust 1" });
    const customer2 = await Management.create({ name: "Cust 2" });
    await customer1.update({ name: "Cust 1a" });
    await customer2.update({ name: "Cust 2a" });
    await customer1.destroy();
    await customer2.destroy();

    expect(await PaperTrail.Version.where({ item_type: "Customer" }).count()).toBe(6);
    expect(await PaperTrail.Version.where({ item_type: "Management" }).count()).toBe(0);
    expect(await PaperTrail.Version.where({ item_subtype: "Customer" }).count()).toBe(3);
    expect(await PaperTrail.Version.where({ item_subtype: "Management" }).count()).toBe(3);
  });
});
