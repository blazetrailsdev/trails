import { beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { NotOnUpdate } from "../dummy-app/app/models.js";

describe("NotOnUpdate", () => {
  useTransactionalFixtures();

  describe("#save_with_version", { meta: { versioning: true } }, () => {
    let record: NotOnUpdate;

    beforeEach(async () => {
      record = await NotOnUpdate.createBang();
    });

    it("creates a version, regardless", async () => {
      await expect(() => record.paperTrail.saveWithVersion()).toChange(
        () => PaperTrail.Version.count(),
        { by: 1 },
      );
    });

    it("captures changes when in_after_callback is true", async () => {
      record.name = "test";
      await record.paperTrail.saveWithVersion({ inAfterCallback: true });
      const changeset = await (await record.versions.last())!.changeset();
      expect(changeset!.get("name")).toEqual([null, "test"]);
    });
  });
});
