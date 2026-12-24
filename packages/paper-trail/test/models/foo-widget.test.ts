import { beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { FooWidget } from "../dummy-app/app/models.js";

describe("FooWidget", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("with a subclass", () => {
    let foo: FooWidget;

    beforeEach(async () => {
      foo = await FooWidget.create();
      await foo.updateBang({ name: "Foo" });
    });

    it("reify with the correct type", async () => {
      expect(await (await PaperTrail.Version.last())!.previous()).toEqualRuby(
        await foo.versions.first(),
      );
      expect(await (await PaperTrail.Version.last())!.next()).toBeNull();
    });

    it("returns the correct originator", async () => {
      PaperTrail.request().whodunnit = "Ben";
      await foo.updateAttribute("name", "Geoffrey");
      expect(await foo.paperTrail.originator()).toBe(PaperTrail.request().whodunnit);
    });

    describe("when destroyed", () => {
      beforeEach(async () => {
        await foo.destroy();
      });

      it("reify with the correct type", async () => {
        expect(await (await foo.versions.last())!.reify()).toBeInstanceOf(FooWidget);
        expect(await (await PaperTrail.Version.last())!.previous()).toEqualRuby(
          await foo.versions[1],
        );
        expect(await (await PaperTrail.Version.last())!.next()).toBeNull();
      });
    });
  });
});
