import { describe, it, expect, beforeEach } from "vitest";
import "../../../../lib/index.js";
import { Base } from "../../../../lib/base.js";
import { fixtures } from "../../../support/use-fixtures.js";
import { currentAdapter } from "../../../support/adapter-helper.js";
import { jsonSharedTestCases, JsonDataType as klass } from "../../json-shared-test-cases.js";
import { assertErrorReported } from "@blazetrails/activesupport/testing/error-reporter-assertions";
import { JSON } from "@blazetrails/ruby-compat/json";
import type { SQLite3Adapter } from "../../../../lib/connection-adapters/sqlite3-adapter.js";

const columnType = "json";

describe.runIf(currentAdapter("SQLite3Adapter"))("SQLite3JSONTest", () => {
  fixtures([]);

  let connection: SQLite3Adapter;

  beforeEach(async () => {
    connection = (await Base.leaseConnection()) as unknown as SQLite3Adapter;
    // eslint-disable-next-line blazetrails/require-table-teardown
    await connection.createTable("json_data_type", {}, (t: any) => {
      t.json("payload", { default: {} });
      t.json("with_defaults", { default: { list: [] } });
      t.json("settings");
    });
  });

  jsonSharedTestCases({ columnType });

  it("default", async () => {
    const defaultVal = { users: "read", posts: ["read", "write"] };
    await connection.addColumn("json_data_type", "permissions", columnType, {
      default: defaultVal,
    });
    await klass.resetColumnInformation();
    await klass.loadSchema();

    expect(klass.columnDefaults["permissions"]).toEqual(defaultVal);
    expect((new klass() as any).permissions).toEqual(defaultVal);
  });

  it("default before type cast", () => {
    expect((new klass() as any).with_defaultsBeforeTypeCast).toBe('{"list":[]}');
  });

  // BLOCKED: rails-8-1-4-1-activerecord-core-and-attributes
  it.skip("invalid json can be updated", async () => {
    const model = (await klass.createBang()) as any;
    await connection.execute(`UPDATE ${klass.tableName} SET payload = '---'`);

    await model.reload();
    expect(model.payloadBeforeTypeCast).toBe("---");
    await assertErrorReported(JSON.ParserError, () => {
      expect(model.payload).toBeNull();
    });

    await model.update({ payload: "no longer invalid" });
    expect(model.payload).toBe("no longer invalid");
  });
});
