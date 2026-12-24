import { beforeEach, describe, expect, it } from "vitest";
import "../../spec-helper.js";
import { days } from "@blazetrails/activesupport";
import { PaperTrail } from "@blazetrails/paper-trail";
import { ObjectAttribute } from "../../../lib/attribute-serializers/object-attribute.js";
import { PostgresUser } from "../../dummy-app/app/models.js";
import { isPostgres } from "../../dummy-app/config/database.js";

describe("ObjectAttribute", () => {
  describe.runIf(isPostgres())("postgres-specific column types", () => {
    beforeEach(async () => {
      await PostgresUser.loadSchema();
      await PaperTrail.Version.loadSchema();
    });

    describe("#serialize", () => {
      it("serializes a postgres array into a plain array", () => {
        const attrs = { post_ids: [1, 2, 3] };
        new ObjectAttribute(PostgresUser).serialize(attrs);
        expect(attrs.post_ids).toEqual([1, 2, 3]);
      });
    });

    describe("#deserialize", () => {
      it("deserializes a plain array correctly", () => {
        const attrs = { post_ids: [1, 2, 3] };
        new ObjectAttribute(PostgresUser).deserialize(attrs);
        expect(attrs.post_ids).toEqual([1, 2, 3]);
      });

      it("deserializes an array serialized with Rails <= 5.0.1 correctly", () => {
        const attrs = { post_ids: "{1,2,3}" };
        new ObjectAttribute(PostgresUser).deserialize(attrs);
        expect(attrs.post_ids).toEqual([1, 2, 3]);
      });

      it("deserializes an array of time objects correctly", () => {
        const date1 = days(1).ago();
        const date2 = days(2).ago();
        const date3 = days(3).ago();
        const attrs = { post_ids: [date1, date2, date3] };
        new ObjectAttribute(PostgresUser).serialize(attrs);
        new ObjectAttribute(PostgresUser).deserialize(attrs);
        expect(attrs.post_ids).toEqualRuby([date1, date2, date3]);
      });
    });
  });
});
