import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { days } from "@blazetrails/activesupport";
import { Gizmo } from "../dummy-app/app/models.js";

describe("Gizmo", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("with a persisted record", () => {
    it("does not use the gizmo `updated_at` as the version's `created_at`", async () => {
      const gizmo = await Gizmo.create({ name: "Fred", created_at: days(1).ago() });
      gizmo.name = "Allen";
      await gizmo.save({ touch: false });
      expect((await gizmo.versions.last())!.created_at).not.toEqualRuby(gizmo.updated_at);
    });
  });
});
