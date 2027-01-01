import { Base, Migration } from "@blazetrails/activerecord";
import { File } from "@blazetrails/ruby-compat/file";
import { rbClassInheritedP } from "@blazetrails/ruby-compat/include";
import { loadIseqEval } from "@blazetrails/ruby-compat/load";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ActiveRecord } from "../../../lib/adapters/active-record.js";
import { Flipper } from "../../../lib/flipper.js";
import { sharedAdapterTests } from "../../../lib/test/shared-adapter-test.js";

Migration.verbose = false;

const execute = async (sql: string) => await (await Base.leaseConnection()).execute(sql);

describe("ActiveRecordTest", () => {
  let adapter: ActiveRecord;

  beforeAll(async () => {
    await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
  });

  beforeEach(async () => {
    await execute(`
      CREATE TABLE flipper_features (
        id integer PRIMARY KEY,
        key text NOT NULL UNIQUE,
        created_at datetime NOT NULL,
        updated_at datetime NOT NULL
      )
    `);

    await execute(`
      CREATE TABLE flipper_gates (
        id integer PRIMARY KEY,
        feature_key text NOT NULL,
        key text NOT NULL,
        value text DEFAULT NULL,
        created_at datetime NOT NULL,
        updated_at datetime NOT NULL
      )
    `);

    await execute(`
      CREATE UNIQUE INDEX index_gates_on_keys_and_value on flipper_gates (feature_key, key, value)
    `);

    adapter = new ActiveRecord();
  });

  afterEach(async () => {
    await execute("DROP table IF EXISTS `flipper_features`");
    await execute("DROP table IF EXISTS `flipper_gates`");
    await execute("DROP table IF EXISTS `cross_product_flipper_features`");
    await execute("DROP table IF EXISTS `cross_product_flipper_gates`");
  });

  sharedAdapterTests(() => adapter);

  it("table prefix uses internal model subclasses", async () => {
    await execute(`
      CREATE TABLE cross_product_flipper_features (
        id integer PRIMARY KEY,
        key text NOT NULL UNIQUE,
        created_at datetime NOT NULL,
        updated_at datetime NOT NULL
      )
    `);

    await execute(`
      CREATE TABLE cross_product_flipper_gates (
        id integer PRIMARY KEY,
        feature_key text NOT NULL,
        key text NOT NULL,
        value text DEFAULT NULL,
        created_at datetime NOT NULL,
        updated_at datetime NOT NULL
      )
    `);

    const crossProductAdapter = new ActiveRecord({ tablePrefix: "cross_product_" });
    const featureClass = crossProductAdapter["_featureClass"];
    const gateClass = crossProductAdapter["_gateClass"];
    const attributes = (klass: typeof Base) =>
      klass.validators().map((validator) => (validator as { attributes?: unknown }).attributes);

    expect(rbClassInheritedP(featureClass, ActiveRecord.Model)).toBeTruthy();
    expect(rbClassInheritedP(gateClass, ActiveRecord.Model)).toBeTruthy();
    expect(attributes(featureClass)).toEqual(attributes(ActiveRecord.Feature));
    expect(attributes(gateClass)).toEqual(attributes(ActiveRecord.Gate));
    expect(featureClass.tableName).toEqual("cross_product_flipper_features");
    expect(gateClass.tableName).toEqual("cross_product_flipper_gates");

    const regularFlipper = Flipper.new(adapter);
    const crossProductFlipper = Flipper.new(crossProductAdapter);

    await regularFlipper.get("product_only").enable();
    await crossProductFlipper.get("cross_product_only").enable();

    expect(await regularFlipper.get("product_only").isEnabled()).toBeTruthy();
    expect(await regularFlipper.get("cross_product_only").isEnabled()).toBeFalsy();
    expect(await crossProductFlipper.get("cross_product_only").isEnabled()).toBeTruthy();
    expect(await crossProductFlipper.get("product_only").isEnabled()).toBeFalsy();
    expect(await ActiveRecord.Feature.pluck("key")).toEqual(["product_only"]);
    expect(await featureClass.pluck("key")).toEqual(["cross_product_only"]);
    expect(await gateClass.pluck("feature_key", "key", "value")).toEqual([
      ["cross_product_only", "boolean", "true"],
    ]);
  });

  it("models honor table name prefixes and suffixes", async () => {
    const lib = File.expandPath("../../../lib/adapters", import.meta.dirname);

    Base.tableNamePrefix = "foo_";
    Base.tableNameSuffix = "_bar";

    try {
      await loadIseqEval(`${lib}/active-record.ts`, true);
      await loadIseqEval(`${lib}/active-record/model.ts`, true);
      const { Feature } = await loadIseqEval(`${lib}/active-record/feature.ts`, true);
      const { Gate } = await loadIseqEval(`${lib}/active-record/gate.ts`, true);

      expect((Feature as typeof Base).tableName).toEqual("foo_flipper_features_bar");
      expect((Gate as typeof Base).tableName).toEqual("foo_flipper_gates_bar");
    } finally {
      Base.tableNamePrefix = "";
      Base.tableNameSuffix = "";

      await loadIseqEval(`${lib}/active-record.ts`, true);
      await loadIseqEval(`${lib}/active-record/model.ts`, true);
      await loadIseqEval(`${lib}/active-record/feature.ts`, true);
      await loadIseqEval(`${lib}/active-record/gate.ts`, true);
    }
  });
});
