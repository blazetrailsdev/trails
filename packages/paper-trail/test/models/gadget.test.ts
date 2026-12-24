import { beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { Gadget } from "../dummy-app/app/models.js";
import { timeCurrent } from "../support/time.js";

describe("Gadget", () => {
  useTransactionalFixtures();

  let gadget: Gadget;

  it("is expected to be_versioned", () => {
    expect(new Gadget()).beVersioned();
  });

  describe("updates", { meta: { versioning: true } }, () => {
    beforeEach(async () => {
      gadget = await Gadget.createBang({ name: "Wrench", brand: "Acme" });
    });

    it("generates a version for updates", async () => {
      await expect(() => gadget.updateAttribute("name", "Hammer")).toChange(
        () => gadget.versions.size(),
        { by: 1 },
      );
    });

    describe("when ignored via symbol", () => {
      it("doesn't generate a version", async () => {
        await expect(() => gadget.updateAttribute("brand", "Picard")).not.toChange(() =>
          gadget.versions.size(),
        );
      });
    });

    describe("when ignored via Hash", () => {
      it("generates a version when the ignored attribute isn't true", async () => {
        await expect(() => gadget.updateAttribute("color", "Blue")).toChange(
          () => gadget.versions.size(),
          { by: 1 },
        );
        expect([...(await (await gadget.versions.last())!.changeset())!.keys()]).toEqual([
          "color",
          "updated_at",
        ]);
      });

      it("doesn't generate a version when the ignored attribute is true", async () => {
        await expect(() => gadget.updateAttribute("color", "Yellow")).not.toChange(() =>
          gadget.versions.size(),
        );
      });
    });

    it("still generates a version when only the `updated_at` attribute is updated", async () => {
      await expect(() => gadget.updateAttribute("updated_at", timeCurrent().plus(1))).toChange(
        () => gadget.versions.size(),
        { by: 1 },
      );
      const changes = YAML.unsafeLoad(
        (await gadget.versions.last())!.object_changes as string,
      ) as Map<string, unknown>;
      expect([...changes.keys()]).toEqual(["updated_at"]);
    });
  });
});
