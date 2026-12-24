import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../../spec-helper.js";
import { OnEmptyArray as EmptyArray, Widget } from "../../dummy-app/app/models.js";

describe("EmptyArray", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("#create", () => {
    it("does not create any version records", async () => {
      const record = await EmptyArray.create({ name: "Alice" });
      expect(await record.versions.length()).toBe(0);
    });
  });

  describe(".paper_trail.update_columns", () => {
    it("creates a version record", async () => {
      const widget = await Widget.create();
      expect(await widget.versions.length()).toBe(1);
      await widget.paperTrail.updateColumns({ name: "Bugle" });
      expect(await widget.versions.length()).toBe(2);
    });
  });

  describe("#update", () => {
    it("does not create any version records", async () => {
      const record = await EmptyArray.create({ name: "Alice" });
      await record.update({ name: "blah" });
      expect(await record.versions.length()).toBe(0);
    });
  });
});
