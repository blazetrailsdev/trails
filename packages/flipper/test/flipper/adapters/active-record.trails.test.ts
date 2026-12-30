import { Base } from "@blazetrails/activerecord";
import { assertQueriesCount } from "@blazetrails/activerecord/testing/query-assertions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActiveRecord } from "../../../lib/adapters/active-record.js";
import { Flipper } from "../../../lib/flipper.js";
import { captureOutput } from "../../support/spec-helpers.js";

const importedConfiguration = Flipper.configuration;

async function createTables(prefix = "", valueType = "text"): Promise<void> {
  const connection = await Base.leaseConnection();
  await connection.createTable(`${prefix}flipper_features`, { force: true }, (t) => {
    t.string("key", { null: false });
    t.timestamps({ null: false });
  });
  await connection.addIndex(`${prefix}flipper_features`, "key", { unique: true });
  await connection.createTable(`${prefix}flipper_gates`, { force: true }, (t) => {
    t.string("feature_key", { null: false });
    t.string("key", { null: false });
    t.column("value", valueType);
    t.timestamps({ null: false });
  });
  await connection.addIndex(`${prefix}flipper_gates`, ["feature_key", "key", "value"], {
    unique: true,
  });
}

describe("ActiveRecord", () => {
  beforeEach(async () => {
    await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
    await ActiveRecord.Feature.resetColumnInformation();
    await ActiveRecord.Gate.resetColumnInformation();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    Base.connectionClass = false;
    await Base.removeConnection();
  });

  describe("with the default tables", () => {
    beforeEach(async () => await createTables());

    it("is the default adapter once its file is imported", async () => {
      Flipper.configuration = importedConfiguration;
      await Flipper.enable("search");
      expect(Flipper.adapterStack()).toBe("memoizable -> active_record");
      expect(await ActiveRecord.Gate.pluck("feature_key", "key", "value")).toEqual([
        ["search", "boolean", "true"],
      ]);
      const feature = (await ActiveRecord.Feature.first()) as unknown as {
        gates: { toArray(): Promise<InstanceType<typeof ActiveRecord.Gate>[]> };
      };
      expect((await feature.gates.toArray()).map((gate) => gate.value)).toEqual(["true"]);
    });

    it("stores a gate of each type, and its sync version", async () => {
      const adapter = new ActiveRecord();
      const flipper = Flipper.new(adapter);
      const feature = flipper.feature("search");
      const expression = Flipper.property("plan").eq("pro");
      const version = new Flipper.SyncVersion("cloud", 7);
      await feature.enablePercentageOfTime(25);
      await feature.enableGroup(":admins");
      await feature.enableGroup(":admins");
      await feature.enableExpression(expression);
      await adapter.setSyncVersion(version);
      const gates = {
        ...adapter.defaultConfig(),
        expression: expression.value,
        groups: new Set(["admins"]),
        percentage_of_time: "25",
      };
      expect(await adapter.get(feature)).toEqualRuby(gates);
      const { groups, actors } = await adapter.get(feature);
      expect((groups as object).constructor).toBe((actors as object).constructor);
      expect(await adapter.getMulti([feature, flipper.feature("other")])).toEqualRuby({
        search: gates,
        other: adapter.defaultConfig(),
      });
      expect((await adapter.syncVersion())!.equals(version)).toBe(true);
      await feature.disableExpression();
      await feature.disableGroup(":admins");
      await feature.disablePercentageOfTime();
      expect(await adapter.get(feature)).toEqualRuby({
        ...adapter.defaultConfig(),
        percentage_of_time: "0",
      });
      await adapter.remove(feature);
      expect([...(await adapter.features())]).toEqual([]);
      expect((await adapter.syncVersion())!.equals(version)).toBe(true);
    });

    it("reads every feature and gate in one query", async () => {
      const adapter = new ActiveRecord();
      const flipper = Flipper.new(adapter);
      await flipper.enableActor("search", new Flipper.Actor("User;1"));
      await flipper.enableActor("search", new Flipper.Actor("User;2"));
      await flipper.add("stats");
      const all = await assertQueriesCount(1, () => adapter.getAll());
      expect(all).toEqualRuby({
        search: { ...adapter.defaultConfig(), actors: new Set(["User;1", "User;2"]) },
        stats: adapter.defaultConfig(),
      });
    });

    it("writes through the writing role when the connection class is one", async () => {
      const connectedTo = vi.spyOn(Base, "connectedTo");
      const adapter = new ActiveRecord();
      const flipper = Flipper.new(adapter);
      await flipper.enable("search");
      expect(connectedTo).not.toHaveBeenCalled();
      Base.connectionClass = true;
      await flipper.enable("search");
      expect(connectedTo).toHaveBeenCalled();
      expect(connectedTo.mock.calls.every(([options]) => options.role === "writing")).toBe(true);
      connectedTo.mockClear();
      expect(await flipper.isEnabled("search")).toBe(true);
      expect(connectedTo).not.toHaveBeenCalled();
    });
  });

  it("builds prefixed models that carry the default models' validators", async () => {
    await createTables("foo_");
    const flipper = Flipper.new(new ActiveRecord({ name: "foo", tablePrefix: "foo_" }));
    expect(flipper.adapter.name).toBe("memoizable");
    await flipper.enable("search");
    expect(await flipper.isEnabled("search")).toBe(true);
    const { _featureClass, _gateClass } = new ActiveRecord({
      tablePrefix: "foo_",
    }) as unknown as {
      _featureClass: typeof ActiveRecord.Feature;
      _gateClass: typeof ActiveRecord.Gate;
    };
    for (const [klass, tableName, defaultClass] of [
      [_featureClass, "foo_flipper_features", ActiveRecord.Feature],
      [_gateClass, "foo_flipper_gates", ActiveRecord.Gate],
    ] as const) {
      expect(klass.tableName).toBe(tableName);
      const described = (model: typeof Base) =>
        model
          .validators()
          .map((validator) => [
            validator.constructor,
            (validator as { attributes?: unknown }).attributes,
          ]);
      expect(described(klass)).toEqual(described(defaultClass));
      expect(described(klass).length).toBeGreaterThan(0);
    }
  });

  it("warns, and refuses an expression, while the value column is a string", async () => {
    await createTables("", "string");
    const adapter = new ActiveRecord();
    const output = await captureOutput(async () => {
      await adapter.features();
      await adapter.features();
    });
    expect(output).toBe(ActiveRecord.VALUE_TO_TEXT_WARNING);
    await expect(
      Flipper.new(adapter).enable("search", Flipper.property("plan").eq("pro")),
    ).rejects.toThrow(ActiveRecord.VALUE_TO_TEXT_WARNING);
  });

  it("warns when the tables are missing", async () => {
    const adapter = new ActiveRecord();
    const output = await captureOutput(async () => {
      await expect(adapter.features()).rejects.toThrow("flipper_features");
    });
    expect(output).toMatch(
      /flipper_gates.*\. You likely need to run `trails g flipper:active-record` and\/or `trails db:migrate`\.\n$/s,
    );
  });
});
