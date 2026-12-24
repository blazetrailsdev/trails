import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../../spec-helper.js";
import { OnDestroy as Destroy } from "../../dummy-app/app/models.js";

describe("Destroy", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("#versions", () => {
    it("only creates one version record, for the destroy event", async () => {
      const record = await Destroy.create({ name: "Alice" });
      await record.update({ name: "blah" });
      await record.destroy();
      expect(await record.versions.length()).toBe(1);
      expect((await record.versions.last())!.event).toBe("destroy");
    });
  });

  describe("#paper_trail_event", () => {
    it("rembembers the custom event name", async () => {
      const record = await Destroy.create({ name: "Alice" });
      record.paperTrailEvent = "banana";
      await record.update({ name: "blah" });
      await record.destroy();
      expect(await record.versions.length()).toBe(1);
      expect((await record.versions.last())!.event).toBe("banana");
    });
  });
});
