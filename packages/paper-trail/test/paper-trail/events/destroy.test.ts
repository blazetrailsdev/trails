import { beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../../spec-helper.js";
import { isPresent } from "@blazetrails/activesupport";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { Destroy } from "../../../lib/events/destroy.js";
import { CelebrityFamily, Skipper } from "../../dummy-app/app/models.js";
import { timeCurrent } from "../../support/time.js";

type Loaded = Map<string, unknown[]>;

describe("Destroy", () => {
  useTransactionalFixtures();

  describe("#data", { meta: { versioning: true } }, () => {
    it("includes correct item_subtype", async () => {
      await CelebrityFamily.loadSchema();
      const carter = new CelebrityFamily({ name: "Carter", path_to_stardom: "Mexican radio" });
      const data = await new Destroy(carter, true).data();
      expect(data.item_type).toBe("Family::Family");
      expect(data.item_subtype).toBe("Family::CelebrityFamily");
    });

    describe("with skipper", () => {
      let skipper: Skipper;
      let data: Record<string, unknown>;

      beforeEach(async () => {
        skipper = await Skipper.createBang({ another_timestamp: timeCurrent() });
        data = await new Destroy(skipper, false).data();
      });

      it("includes `object` without skipped attributes", () => {
        const object = YAML.unsafeLoad(data.object as string) as Loaded;
        expect(object.get("id")).toBe(skipper.id);
        expect(object).toHaveKey("updated_at");
        expect(object).toHaveKey("created_at");
        expect(object).not.toHaveKey("another_timestamp");
      });

      it("includes `object_changes` without skipped and ignored attributes", () => {
        const changes = YAML.unsafeLoad(data.object_changes as string) as Loaded;
        expect(changes.get("id")).toEqual([skipper.id, null]);
        expect(isPresent(changes.get("updated_at")![0])).toBeTruthy();
        expect(changes.get("updated_at")![1]).toBeNull();
        expect(changes).not.toHaveKey("created_at");
        expect(changes).not.toHaveKey("another_timestamp");
      });
    });
  });
});
