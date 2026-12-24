import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "./spec-helper.js";
import { Base } from "@blazetrails/activerecord";
import { PaperTrail } from "@blazetrails/paper-trail";
import * as models from "./dummy-app/app/models.js";
import { isPostgres } from "./dummy-app/config/database.js";

const POSTGRES_ONLY = ["PostgresUser", "Fruit", "JsonVersion", "Vegetable", "JsonbVersion"];

const COLUMNS: Record<string, string[]> = {
  versions:
    "id item_type item_id item_subtype event whodunnit object object_changes transaction_id created_at answer action question article_id title ip user_agent",
  post_versions: "id item_type item_id event whodunnit object created_at ip user_agent",
  no_object_versions: "id item_type item_id event whodunnit created_at object_changes metadatum",
  widgets:
    "id name a_text an_integer a_float a_decimal a_datetime a_time a_date a_boolean type created_at updated_at",
  custom_primary_key_records: "uuid name created_at updated_at",
  legacy_widgets: "id name version",
} as never;

describe("the dummy application", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  const classes = Object.entries(models as Record<string, unknown>).filter(
    (entry): entry is [string, typeof Base] =>
      typeof entry[1] === "function" && entry[1].prototype instanceof Base,
  );

  it("has a table for every model", async () => {
    expect(classes.length).toBeGreaterThan(70);
    for (const [name, klass] of classes) {
      if (klass.isAbstractClass() || (!isPostgres() && POSTGRES_ONLY.includes(name))) continue;
      expect([name, await klass.tableExists()]).toEqual([name, true]);
    }
  });

  it("has the columns of the upstream migration", async () => {
    const connection = await Base.leaseConnection();
    for (const [table, columns] of Object.entries(COLUMNS)) {
      const names = (await connection.columns(table)).map((column) => column.name);
      expect([table, names.sort()]).toEqual([
        table,
        (columns as unknown as string).split(" ").sort(),
      ]);
    }
  });

  it("records a create, an update and a destroy", async () => {
    const widget = await models.Widget.create({ name: "Henry" });
    await widget.update({ name: "Harry" });
    await widget.destroy();
    expect((await widget.versions.reload()).map((version) => version.event)).toEqual([
      "create",
      "update",
      "destroy",
    ]);
  });

  it("starts a test with the request's own switches", () => {
    PaperTrail.request().enableModel(models.Elephant);
    expect(PaperTrail.request().isEnabledForModel(models.Elephant)).toBe(true);
    expect(PaperTrail.request().isEnabledForModel(models.Animal)).toBe(true);
  });
});
