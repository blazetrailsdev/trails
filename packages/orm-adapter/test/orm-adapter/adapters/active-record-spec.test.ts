import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import "@blazetrails/vitest-matchers";
import { Base, Schema } from "@blazetrails/activerecord";
import { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbModName, TopLevel } from "@blazetrails/ruby-compat/object";
import { ambientConnection } from "../../../../activerecord/test/support/rocket-tables.js";
import { fixtures } from "../../../../activerecord/test/support/use-fixtures.js";
import "../../../lib/index.js";
import type { ActiveRecord } from "../../../lib/adapters/active-record.js";
import { exampleAppWithOrmAdapter } from "../example-app-shared.js";

type Adapted = typeof Base & { toAdapter(): ActiveRecord };
type Exposed = { conditionsToFields(conditions: Record<string, unknown>): Record<string, unknown> };

class User extends Base {
  declare name: string | null;
  declare rating: number | null;

  static {
    this.hasMany("notes", { as: "owner" });
  }
}

class AbstractNoteClass extends Base {
  static {
    this.abstractClass = true;
  }
}

class Note extends AbstractNoteClass {
  static {
    this.belongsTo("owner", { polymorphic: true });
  }
}

class PerverseNote extends Note {
  static {
    this.belongsTo("user", { foreignKey: "owner_id" });
    this.belongsTo("pwner", {
      polymorphic: true,
      foreignKey: "owner_id",
      foreignType: "owner_type",
    });
  }
}

constSet(TopLevel, "User", User);
constSet(TopLevel, "Note", Note);

describe("[ActiveRecord orm adapter]", () => {
  const { canonicalTables } = fixtures({}, { useTransactionalTests: false });

  beforeAll(async () => {
    await Schema.get(8.0).define({ version: 0 }, async (schema) => {
      await schema.createTable("users", { force: true }, (t) => {
        t.string("name");
        t.integer("rating");
      });
      await schema.createTable("notes", { force: true }, (t) => {
        t.belongsTo("owner", { polymorphic: true });
      });
    });
  });

  afterAll(async () => {
    const connection = await ambientConnection();
    await connection.dropTable("notes");
    await connection.dropTable("users");
    await canonicalTables(connection, ["users"]);
  });

  beforeEach(async () => {
    await User.deleteAll();
    await Note.deleteAll();
  });

  exampleAppWithOrmAdapter(
    () => User as unknown as Adapted,
    () => Note as unknown as Adapted,
  );

  describe("#conditions_to_fields", () => {
    it("reads a HashWithIndifferentAccess as its pairs, so a miss finds nothing", async () => {
      const adapter = (User as unknown as Adapted).toAdapter();
      const fred = await User.createBang({ name: "Fred" });
      const miss = new HashWithIndifferentAccess({ name: "Betty" });
      expect(await adapter.findFirst(miss as never)).toBeNull();
      const hit = new HashWithIndifferentAccess({ name: "Fred" });
      expect(await adapter.findFirst(hit as never)).toEqualRuby(fred);
    });

    describe("with non-standard association keys", () => {
      const adapter = () => (PerverseNote as unknown as Adapted).toAdapter() as unknown as Exposed;

      it("should convert polymorphic object in conditions to the appropriate fields", async () => {
        const user = await User.createBang();
        expect(adapter().conditionsToFields({ pwner: user })).toEqual({
          owner_id: user.id,
          owner_type: rbModName(user.constructor),
        });
      });

      it("should convert belongs_to object in conditions to the appropriate fields", async () => {
        const user = await User.createBang();
        expect(adapter().conditionsToFields({ user })).toEqual({ owner_id: user.id });
      });
    });
  });
});
