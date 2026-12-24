import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../../spec-helper.js";
import { Update } from "../../../lib/events/update.js";
import { CelebrityFamily } from "../../dummy-app/app/models.js";

describe("Update", () => {
  useTransactionalFixtures();

  describe("#data", { meta: { versioning: true } }, () => {
    describe("when is_touch false", () => {
      it("object_changes is present", async () => {
        const carter = await CelebrityFamily.create({
          name: "Carter",
          path_to_stardom: "Mexican radio",
        });
        carter.path_to_stardom = "Johnny";
        const data = await new Update(carter, false, false, null).data();
        expect(data.object_changes).toBe("---\npath_to_stardom:\n- Mexican radio\n- Johnny\n");
      });
    });

    describe("when is_touch true", () => {
      it("object_changes is nil", async () => {
        const carter = await CelebrityFamily.create({
          name: "Carter",
          path_to_stardom: "Mexican radio",
        });
        carter.path_to_stardom = "Johnny";
        const data = await new Update(carter, false, true, null).data();
        expect(data.object_changes ?? null).toBeNull();
      });
    });
  });
});
