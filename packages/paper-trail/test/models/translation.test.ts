import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { Translation } from "../dummy-app/app/models.js";

async function newTranslation(attributes: Record<string, unknown>): Promise<Translation> {
  await Translation.loadSchema();
  return new Translation(attributes);
}

describe("Translation", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("with non-US translations", () => {
    it("not change the number of versions", async () => {
      await Translation.createBang({ headline: "Headline" });
      expect(await PaperTrail.Version.count()).toBe(0);
    });

    describe("when after update", () => {
      it("not change the number of versions", async () => {
        const translation = await Translation.createBang({ headline: "Headline" });
        await translation.update({ content: "Content" });
        expect(await PaperTrail.Version.count()).toBe(0);
      });
    });

    describe("when after destroy", () => {
      it("not change the number of versions", async () => {
        const translation = await Translation.createBang({ headline: "Headline" });
        await translation.destroy();
        expect(await PaperTrail.Version.count()).toBe(0);
      });
    });

    describe("when after touch", () => {
      it("not change the number of versions", async () => {
        const translation = await Translation.createBang({ headline: "Headline" });
        await translation.touch();
        expect(await PaperTrail.Version.count()).toBe(0);
      });
    });
  });

  describe("with US translations", () => {
    describe("with drafts", () => {
      it("creation does not change the number of versions", async () => {
        const translation = await newTranslation({ headline: "Headline" });
        translation.language_code = "US";
        translation.draft_status = "DRAFT";
        await translation.saveBang();
        expect(await PaperTrail.Version.count()).toBe(0);
      });

      it("update does not change the number of versions", async () => {
        const translation = await newTranslation({ headline: "Headline" });
        translation.language_code = "US";
        translation.draft_status = "DRAFT";
        await translation.saveBang();
        await translation.update({ content: "Content" });
        expect(await PaperTrail.Version.count()).toBe(0);
      });

      it("touch does not change the number of versions", async () => {
        const translation = await newTranslation({ headline: "Headline" });
        translation.language_code = "US";
        translation.draft_status = "DRAFT";
        await translation.saveBang();
        await translation.touch();
        expect(await PaperTrail.Version.count()).toBe(0);
      });
    });

    describe("with non-drafts", () => {
      it("create changes the number of versions", async () => {
        await Translation.createBang({ headline: "Headline", language_code: "US" });
        expect(await PaperTrail.Version.count()).toBe(1);
      });

      it("update changes the number of versions", async () => {
        const translation = await Translation.createBang({
          headline: "Headline",
          language_code: "US",
        });
        await translation.update({ content: "Content" });
        expect(await PaperTrail.Version.count()).toBe(2);
        expect(await translation.versions.size()).toBe(2);
      });

      it("touch changes the number of versions", async () => {
        const translation = await Translation.createBang({
          headline: "Headline",
          language_code: "US",
        });
        await translation.touch();
        expect(await PaperTrail.Version.count()).toBe(2);
        expect(await translation.versions.size()).toBe(2);
      });

      it("destroy changes the number of versions", async () => {
        const translation = await newTranslation({ headline: "Headline" });
        translation.language_code = "US";
        await translation.saveBang();
        await translation.destroy();
        expect(await PaperTrail.Version.count()).toBe(2);
        expect(await translation.versions.size()).toBe(2);
      });
    });
  });
});
