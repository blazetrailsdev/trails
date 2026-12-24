import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { Wotsit } from "../dummy-app/app/models.js";

describe("Wotsit", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  it("update! records timestamps", async () => {
    const wotsit = await Wotsit.createBang({ name: "wotsit" });
    await wotsit.updateBang({ name: "changed" });
    const reified = (await (await wotsit.versions.last())!.reify()) as Wotsit;
    expect(reified.created_at).not.toBeNull();
    expect(reified.updated_at).not.toBeNull();
  });

  it("update! does not raise error", async () => {
    const wotsit = await Wotsit.createBang({ name: "name1" });
    await expect(wotsit.updateBang({ name: "name2" })).resolves.not.toThrow();
  });
});
