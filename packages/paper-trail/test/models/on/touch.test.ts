import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../../spec-helper.js";
import { OnTouch as Touch } from "../../dummy-app/app/models.js";

describe("Touch", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("#create", () => {
    it("does not create a version", async () => {
      const record = await Touch.create({ name: "Alice" });
      expect(await record.versions.count()).toBe(0);
    });
  });

  describe("#touch", () => {
    it("creates a version", async () => {
      const record = await Touch.create({ name: "Alice" });
      await expect(() => record.touch()).toChange(() => record.versions.count(), { by: 1 });
      expect((await record.versions.last())!.event).toBe("update");
    });

    it("saves a object", async () => {
      const record = await Touch.create({ name: "Alice" });
      await record.touch();
      expect(((await (await record.versions.last())!.reify()) as Touch).name).toBe("Alice");
    });
  });

  describe("#update", () => {
    it("does not create a version", async () => {
      const record = await Touch.create({ name: "Alice" });
      await record.update({ name: "Andrew" });
      expect(await record.versions.count()).toBe(0);
    });
  });
});
