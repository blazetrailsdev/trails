import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { Document } from "../dummy-app/app/models.js";

describe("Document", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("have_a_version_with matcher", () => {
    it("works with custom versions association", async () => {
      const document = await Document.createBang({ name: "Foo" });
      await document.updateBang({ name: "Bar" });
      await expect(document).haveAVersionWith({ name: "Foo" });
    });
  });

  describe("#paper_trail.next_version", () => {
    it("returns the expected document", async () => {
      const doc = await Document.create();
      await doc.update({ name: "Doc 1" });
      const reified = (await (await doc.paperTrailVersions.last())!.reify()) as Document;
      expect(doc.name).toBe(((await reified.paperTrail.nextVersion()) as Document).name);
    });
  });

  describe("#paper_trail.previous_version", () => {
    it("returns the expected document", async () => {
      const doc = await Document.create();
      await doc.update({ name: "Doc 1" });
      await doc.update({ name: "Doc 2" });
      expect(await doc.paperTrailVersions.length()).toBe(3);
      expect(((await doc.paperTrail.previousVersion()) as Document).name).toBe("Doc 1");
    });
  });

  describe("#paper_trail_versions", () => {
    it("returns the expected version records", async () => {
      const doc = await Document.create();
      await doc.update({ name: "Doc 1" });
      expect(await doc.paperTrailVersions.length()).toBe(2);
      expect((await doc.paperTrailVersions).map((v) => v.event)).toContainExactly(
        "create",
        "update",
      );
    });
  });

  describe("#versions", () => {
    it("does not respond to versions method", async () => {
      const doc = await Document.create();
      await doc.update({ name: "Doc 1" });
      expect(doc).not.toRespondTo("versions");
    });
  });
});
