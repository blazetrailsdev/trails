import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { Boolit } from "../dummy-app/app/models.js";
import { CustomJsonSerializer } from "../support/custom-json-serializer.js";
import { FFaker } from "../support/ffaker.js";

describe("Boolit", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  let boolit: Boolit;

  beforeEach(async () => {
    boolit = await Boolit.createBang();
    await boolit.updateBang({ name: FFaker.Name.name() });
  });

  it("has two versions", async () => {
    expect(await boolit.versions.size()).toBe(2);
  });

  it("can be reified and persisted", async () => {
    await expect(
      (async () => (await (await boolit.versions.last())!.reify())!.saveBang())(),
    ).resolves.not.toThrow();
  });

  describe("when Instance falls out of default scope", () => {
    beforeEach(async () => {
      await boolit.updateBang({ scoped: false });
    });

    it("is NOT scoped", async () => {
      expect(await Boolit.first()).toBeNull();
    });

    it("still can be reified and persisted", async () => {
      await expect(
        (async () => (await boolit.paperTrail.previousVersion())!.saveBang())(),
      ).resolves.not.toThrow();
    });

    describe("with `nil` attributes on the live instance", () => {
      beforeEach(async () => {
        PaperTrail.serializer = CustomJsonSerializer;
        await boolit.updateBang({ name: null });
        await boolit.updateBang({ name: FFaker.Name.name() });
      });

      afterEach(() => {
        PaperTrail.serializer = PaperTrail.Serializers.YAML;
      });

      it("does not overwrite that attribute during the reification process", async () => {
        expect(((await boolit.paperTrail.previousVersion()) as Boolit).name).toBeNull();
      });
    });
  });
});
