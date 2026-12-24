import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { Base } from "@blazetrails/activerecord";
import {
  AfterDestroyModifier,
  BeforeDestroyModifier,
  CreateModifier,
  DefaultModifier,
  NoArgDestroyModifier,
  UpdateModifier,
} from "../dummy-app/app/models.js";
import { FFaker } from "../support/ffaker.js";

describe("CallbackModifier", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("paper_trail_on_destroy", () => {
    it("adds :destroy to paper_trail_options[:on]", async () => {
      const modifier = await NoArgDestroyModifier.createBang({
        some_content: FFaker.Lorem.sentence(),
      });
      expect(modifier.paperTrailOptions.on).toEqual(["destroy"]);
    });

    describe("when :before", () => {
      it("creates the version before destroy", async () => {
        const modifier = await BeforeDestroyModifier.createBang({
          some_content: FFaker.Lorem.sentence(),
        });
        await modifier.testDestroy();
        expect(
          (
            (await (await modifier.versions.last())!.reify()) as BeforeDestroyModifier
          ).isFlaggedDeleted(),
        ).toBeFalsy();
      });
    });

    describe.runIf(!Base.belongsToRequiredByDefault)("when :after", () => {
      it("creates the version after destroy", async () => {
        const modifier = await AfterDestroyModifier!.createBang({
          some_content: FFaker.Lorem.sentence(),
        });
        await modifier.testDestroy();
        expect(
          (
            (await (await modifier.versions.last())!.reify()) as BeforeDestroyModifier
          ).isFlaggedDeleted(),
        ).toBeTruthy();
      });
    });

    describe("when no argument", () => {
      it("defaults to before destroy", async () => {
        const modifier = await NoArgDestroyModifier.createBang({
          some_content: FFaker.Lorem.sentence(),
        });
        await modifier.testDestroy();
        expect(
          (
            (await (await modifier.versions.last())!.reify()) as BeforeDestroyModifier
          ).isFlaggedDeleted(),
        ).toBeFalsy();
      });
    });
  });

  describe("paper_trail_on_update", () => {
    it("adds :update to paper_trail_options[:on]", async () => {
      const modifier = await UpdateModifier.createBang({ some_content: FFaker.Lorem.sentence() });
      expect(modifier.paperTrailOptions.on).toEqual(["update"]);
    });

    it("creates a version", async () => {
      const modifier = await UpdateModifier.createBang({ some_content: FFaker.Lorem.sentence() });
      await modifier.updateBang({ some_content: "modified" });
      expect((await modifier.versions.last())!.event).toBe("update");
    });
  });

  describe("paper_trail_on_create", () => {
    it("adds :create to paper_trail_options[:on]", async () => {
      const modifier = await CreateModifier.createBang({ some_content: FFaker.Lorem.sentence() });
      expect(modifier.paperTrailOptions.on).toEqual(["create"]);
    });

    it("creates a version", async () => {
      const modifier = await CreateModifier.createBang({ some_content: FFaker.Lorem.sentence() });
      expect((await modifier.versions.last())!.event).toBe("create");
    });
  });

  describe("when no callback-method used", () => {
    it("sets paper_trail_options[:on] to [:create, :update, :destroy]", async () => {
      const modifier = await DefaultModifier.createBang({ some_content: FFaker.Lorem.sentence() });
      expect(modifier.paperTrailOptions.on).toEqual(["create", "update", "destroy", "touch"]);
    });

    it("tracks destroy", async () => {
      const modifier = await DefaultModifier.createBang({ some_content: FFaker.Lorem.sentence() });
      await modifier.destroy();
      expect((await modifier.versions.last())!.event).toBe("destroy");
    });

    it("tracks update", async () => {
      const modifier = await DefaultModifier.createBang({ some_content: FFaker.Lorem.sentence() });
      await modifier.updateBang({ some_content: "modified" });
      expect((await modifier.versions.last())!.event).toBe("update");
    });

    it("tracks create", async () => {
      const modifier = await DefaultModifier.createBang({ some_content: FFaker.Lorem.sentence() });
      expect((await modifier.versions.last())!.event).toBe("create");
    });
  });

  describe("when only one callback-method", () => {
    it("does only track the corresponding event", async () => {
      const modifier = await CreateModifier.createBang({ some_content: FFaker.Lorem.sentence() });
      await modifier.updateBang({ some_content: "modified" });
      await modifier.testDestroy();
      expect((await modifier.versions).map((v) => v.event)).toEqual(["create"]);
    });
  });
});
