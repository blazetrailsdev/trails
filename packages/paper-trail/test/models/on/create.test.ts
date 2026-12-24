import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../../spec-helper.js";
import { OnCreate as Create } from "../../dummy-app/app/models.js";

describe("Create", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("#versions", () => {
    it("only have a version for the create event", async () => {
      const record = await Create.create({ name: "Alice" });
      await record.update({ name: "blah" });
      await record.destroy();
      expect(await record.versions.length()).toBe(1);
      expect((await record.versions.last())!.event).toBe("create");
    });
  });

  describe("#paper_trail_event", () => {
    it("rembembers the custom event name", async () => {
      await Create.loadSchema();
      const record = new Create();
      record.paperTrailEvent = "banana";
      await record.update({ name: "blah" });
      await record.destroy();
      expect(await record.versions.length()).toBe(1);
      expect((await record.versions.last())!.event).toBe("banana");
    });
  });

  describe("#touch", () => {
    it("does not create a version", async () => {
      const record = await Create.create({ name: "Alice" });
      await expect(() => record.touch()).not.toChange(() => record.versions.count());
    });
  });
});
