import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { LegacyWidget } from "../dummy-app/app/models.js";

describe("LegacyWidget", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("#custom_version", () => {
    it("knows which version it came from", async () => {
      const widget = await LegacyWidget.create({ name: "foo", version: 2 });
      for (const name of ["bar", "baz"]) await widget.update({ name });
      const version = (await widget.versions.last())!;
      const reified = (await version.reify()) as LegacyWidget;
      expect(reified.customVersion).toEqualRuby(version);
    });
  });

  describe("#previous_version", () => {
    it("return its previous self", async () => {
      const widget = await LegacyWidget.create({ name: "foo", version: 2 });
      for (const name of ["bar", "baz"]) await widget.update({ name });
      const version = (await widget.versions.last())!;
      const reified = (await version.reify()) as LegacyWidget;
      expect(await reified.paperTrail.previousVersion()).toEqualRuby(
        await (await reified.versions.toArray()).at(-2)!.reify(),
      );
    });
  });

  describe("#update", () => {
    it("does not create a PT version record because the updated column is ignored", async () => {
      await (await LegacyWidget.create()).update({ version: 1 });
      expect(await PaperTrail.Version.count()).toBe(1);
    });
  });

  describe("#version", () => {
    it("is a normal attribute and has nothing to do with PT", async () => {
      const widget = await LegacyWidget.create({ name: "foo", version: 2 });
      expect(await widget.versions.size()).toBe(1);
      expect(widget.version).toBe(2);
      await widget.update({ version: 3 });
      expect(widget.version).toBe(3);
    });
  });
});
