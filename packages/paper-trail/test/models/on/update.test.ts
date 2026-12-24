import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../../spec-helper.js";
import { OnUpdate as Update } from "../../dummy-app/app/models.js";

describe("Update", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("#versions", () => {
    it("only creates one version record, for the update event", async () => {
      const record = await Update.create({ name: "Alice" });
      await record.update({ name: "blah" });
      await record.destroy();
      expect(await record.versions.length()).toBe(1);
      expect((await record.versions.last())!.event).toBe("update");
    });
  });

  describe("#paper_trail_event", () => {
    it("rembembers the custom event name", async () => {
      const record = await Update.create({ name: "Alice" });
      record.paperTrailEvent = "banana";
      await record.update({ name: "blah" });
      await record.destroy();
      expect(await record.versions.length()).toBe(1);
      expect((await record.versions.last())!.event).toBe("banana");
    });
  });

  describe("#touch", () => {
    it("does not create a version", async () => {
      const record = await Update.create({ name: "Alice" });
      await expect(() => record.touch()).not.toChange(() => record.versions.count());
    });
  });
});
