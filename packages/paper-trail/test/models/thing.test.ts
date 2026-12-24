import { beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { rbObjSingletonClass } from "@blazetrails/ruby-compat/object";
import { PrefixVersionsInspectWithCount } from "../dummy-app/app/models/concerns/prefix-versions-inspect-with-count.js";
import { Thing } from "../dummy-app/app/models.js";

class ExtendedByPrefixVersionsInspectWithCount {
  static [Symbol.hasInstance](object: object): boolean {
    return isModuleIncluded(rbObjSingletonClass(object), PrefixVersionsInspectWithCount);
  }
}

describe("Thing", () => {
  useTransactionalFixtures();

  describe("#versions", { meta: { versioning: true } }, () => {
    let thing: Thing;

    beforeEach(async () => {
      thing = await Thing.createBang();
    });

    it("applies the scope option", () => {
      expect(Thing.reflectOnAssociation("versions")!.scope).toBeTypeOf("function");
      expect(thing.versions.toSql()).toEndWith("ORDER BY id desc");
    });

    it("applies the extend option", async () => {
      expect(thing.versions).toBeInstanceOf(ExtendedByPrefixVersionsInspectWithCount);
      expect(await thing.versions.inspect()).toStartWith("1 versions:");
    });
  });
});
