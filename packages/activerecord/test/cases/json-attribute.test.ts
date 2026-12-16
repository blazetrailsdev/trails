import { describe, it, expect, beforeEach } from "vitest";
import { constSet } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { assertErrorReported } from "@blazetrails/activesupport/testing/error-reporter-assertions";
import { Base } from "../../lib/index.js";
import type { AbstractAdapter } from "../../lib/connection-adapters/abstract-adapter.js";
import type { TableDefinition } from "../../lib/connection-adapters/abstract/schema-definitions.js";
import { fixtures } from "../support/use-fixtures.js";
import { jsonSharedTestCases, JsonDataType } from "./json-shared-test-cases.js";

describe("JsonAttributeTest", () => {
  fixtures({}, { useTransactionalTests: false });

  class JsonDataTypeOnText extends JsonDataType {
    static {
      this.tableName = "json_data_type";

      this.attribute("payload", "json");
      this.attribute("settings", "json");

      this.storeAccessor("settings", "resolution");
      constSet(TopLevel, "JsonDataTypeOnText", this);
    }
  }

  let connection: AbstractAdapter;

  beforeEach(async () => {
    connection = await Base.leaseConnection();
    await connection.dropTable("json_data_type", { ifExists: true });

    await connection.createTable("json_data_type", {}, (t: TableDefinition) => {
      t.string("payload");
      t.string("settings");
    });
  });

  jsonSharedTestCases({ columnType: "string", klass: () => klass() });

  it("invalid json can be updated", async () => {
    const model = await klass().createBang();
    await connection.execute(`UPDATE ${klass().tableName} SET payload = '---'`);

    await model.reload();
    expect(model.readAttributeBeforeTypeCast("payload")).toBe("---");
    await assertErrorReported(JSON.ParserError, () => {
      expect(model.payload).toBeNull();
    });

    await model.update({ payload: "no longer invalid" });
    expect(model.payload).toBe("no longer invalid");
  });

  function klass(): typeof JsonDataType {
    return JsonDataTypeOnText;
  }
});
