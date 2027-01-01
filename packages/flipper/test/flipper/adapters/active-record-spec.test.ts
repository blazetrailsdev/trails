import { Base, Migration, VERSION } from "@blazetrails/activerecord";
import "@blazetrails/activerecord/connection-adapters/sqlite3-adapter";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks";
import { constantize } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { loadIseqEval, rbFLoad } from "@blazetrails/ruby-compat/load";
import { Open3 } from "@blazetrails/ruby-compat/open3";
import { env as ENV, getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";
import { Set } from "@blazetrails/ruby-compat/set";
import { buildTemplates } from "@blazetrails/trails-tsc";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdapterThing } from "../../../lib/adapter.js";
import { ActiveRecord } from "../../../lib/adapters/active-record.js";
import type { DSL } from "../../../lib/dsl.js";
import type { Feature } from "../../../lib/feature.js";
import { Flipper } from "../../../lib/flipper.js";
import type { Gate } from "../../../lib/gate.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";
import { anAdapterThatProtectsItsSyncVersionKey } from "../../support/protects-feature-list.js";
import { buildFlipper, captureOutput, silence } from "../../support/spec-helpers.js";

Migration.verbose = false;
DatabaseTasks.root = import.meta.dirname;

const Adapters = Flipper.Adapters as typeof Flipper.Adapters & {
  ActiveRecord: typeof ActiveRecord;
};
const ARCONN = ENV["ARCONN"] ?? "";

const CONFIGS = [
  {
    adapter: "sqlite3",
    database: ":memory:",
  },

  {
    adapter: "mysql2",
    encoding: "utf8mb4",
    host: ENV["MYSQL_HOST"],
    username: ENV["MYSQL_USER"] ?? "root",
    password: ENV["MYSQL_PASSWORD"] ?? "",
    database: ENV["MYSQL_DATABASE"] ?? "flipper_test",
    port: ENV["DB_PORT"] ?? 3306,
  },

  {
    adapter: "postgresql",
    encoding: "unicode",
    host: ENV["POSTGRES_HOST"] ?? "127.0.0.1",
    username: ENV["POSTGRES_USER"] ?? "",
    password: ENV["POSTGRES_PASSWORD"] ?? "",
    database: ENV["POSTGRES_DATABASE"] ?? "flipper_test",
  },
];

function isActiveConnections(): boolean {
  return Base.connectionHandler.hasActiveConnections("all");
}

function clearActiveConnectionsBang(): void {
  Base.connectionHandler.clearActiveConnectionsBang("all");
}

async function clearAllConnectionsBang(): Promise<void> {
  await Base.connectionHandler.clearAllConnectionsBang("all");
}

const capture3 = (script: string) =>
  Open3.capture3(
    getProcessAdapter().execPath!(),
    "--import",
    "tsx",
    "--no-warnings",
    "--input-type=module",
    "-e",
    script,
    { chdir: File.expandPath("../../..", import.meta.dirname) },
  );

const ADAPTER_FILE = File.expandPath("../../../lib/adapters/active-record.ts", import.meta.dirname);

describe("Flipper::Adapters::ActiveRecord", () => {
  const subject = () => new ActiveRecord();

  beforeAll(async () => {
    const parent = File.expandPath("../../../tmp", import.meta.dirname);
    FileUtils.mkdirP(parent);
    const directory = Dir.mktmpdir("active-record-spec", parent);
    try {
      const template = File.join(directory, "migration.ts.tt");
      FileUtils.cp(
        File.expandPath(
          "../../../lib/generators/flipper/templates/migration.ts.tt",
          import.meta.dirname,
        ),
        template,
      );
      await buildTemplates([template]);
      const { default: migration } = (await import(`${template}.js`)) as {
        default: (this: { migrationVersion(): string }) => Promise<string>;
      };
      const migrationVersion = `${VERSION.MAJOR}.${VERSION.MINOR}`;
      const file = File.join(directory, "create_flipper_tables.js");
      File.write(file, await migration.call({ migrationVersion: () => migrationVersion }));
      await rbFLoad(file);
    } finally {
      FileUtils.rmRf(directory);
    }
  });

  afterEach(() => {
    Flipper.instance = null;
    Flipper.configuration = null;
  });

  for (const config of CONFIGS) {
    describe.runIf(config.adapter === "sqlite3" || config.adapter === ARCONN)(
      `with ${config.adapter}`,
      () => {
        const createDatabase = async () => {
          await silence(() => DatabaseTasks.create(config));
          Flipper.configuration = null;
        };
        const dropDatabase = () => silence(() => DatabaseTasks.drop(config));

        describe("with tables created", () => {
          let flipper: DSL;

          beforeAll(createDatabase);

          beforeEach(async () => {
            flipper = buildFlipper();
            await silence(async () => {
              await DatabaseTasks.purge(config);
              await (constantize("CreateFlipperTables") as typeof Migration).migrate("up");
            });

            await ActiveRecord.Feature.resetColumnInformation();
            await ActiveRecord.Gate.resetColumnInformation();
          });

          afterAll(dropDatabase);

          aFlipperAdapter(subject);
          anAdapterThatStoresItsSyncVersion(subject);
          describe("it should behave like an adapter that protects its sync version key", () => {
            anAdapterThatProtectsItsSyncVersionKey(subject);
          });

          it("does not let another process sync older flags over newer ones", async () => {
            const remote = async (enabled: boolean, number: number) => {
              const adapter = new Flipper.Adapters.Memory();
              if (enabled) await Flipper.new(adapter).enable("search");
              await adapter.setSyncVersion(new Flipper.SyncVersion("scope", number));
              return adapter;
            };

            const processA = new ActiveRecord();
            const processB = new ActiveRecord();

            const { Synchronizer } = Flipper.Adapters.Sync;
            await new Synchronizer(processA, await remote(true, 10)).call();
            await new Synchronizer(processB, await remote(false, 8)).call();

            expect(await Flipper.new(new ActiveRecord()).isEnabled("search")).toBe(true);
            expect((await new ActiveRecord().syncVersion())!.number).toEqual(10);
          });

          it("should load actor ids fine", async () => {
            await flipper.enablePercentageOfTime("foo", 1);

            await ActiveRecord.Gate.createBang({
              feature_key: "foo",
              key: "actors",
              value: "Organization;4",
            });

            flipper = Flipper.new(subject());
            await flipper.preload(["foo"]);
          });

          it("ignores gate rows with unknown keys", async () => {
            const adapter = subject();
            const flipper = Flipper.new(adapter);
            await flipper.enableActor("foo", new Flipper.Actor("User;1"));

            await ActiveRecord.Gate.createBang({
              feature_key: "foo",
              key: "not_a_real_gate",
              value: "junk",
            });

            const expected = { ...adapter.defaultConfig(), actors: new Set(["User;1"]) };
            const feature = flipper.get("foo");
            expect(await adapter.get(feature)).toEqualRuby(expected);
            expect(await adapter.getMulti([feature])).toEqualRuby({ foo: expected });
            expect(await adapter.getAll()).toEqualRuby({ foo: expected });
          });

          it("should not poison wrapping transactions", async () => {
            const flipper = Flipper.new(subject());

            const actor = { flipperId: "flipper-id-123" };
            await flipper.enableActor("foo", actor);

            await Base.transaction(async () => {
              await flipper.enableActor("foo", actor);
              expect(await ActiveRecord.Gate.count()).toEqual(1);
            });
          });

          it("warns once if the gates value column is not text", async () => {
            const columnForAttribute = vi
              .spyOn(ActiveRecord.Gate, "columnForAttribute")
              .mockImplementation((name) => {
                if (name !== "value") throw new ArgumentError(`unexpected arguments: ${name}`);
                return { type: "string" };
              });

            try {
              const adapter = subject();
              const output = await captureOutput(async () => {
                for (let i = 0; i < 2; i++) await adapter.features();
              });

              expect(output.match(/Your database needs to be migrated/g)?.length).toEqual(1);
            } finally {
              columnForAttribute.mockRestore();
            }
          });

          describe("ActiveRecord connection_pool", () => {
            let adapter: ActiveRecord;
            let feature: Feature;

            beforeEach(() => {
              clearActiveConnectionsBang();
              adapter = subject();
              feature = new Flipper.Feature("search", adapter);
            });

            describe("#features", () => {
              it("does not hold onto connections", async () => {
                expect(isActiveConnections()).toBe(false);
                await adapter.features();
                expect(isActiveConnections()).toBe(false);
              });

              it("does not release previously held connection", async () => {
                await Base.leaseConnection();
                expect(isActiveConnections()).toBe(true);
                await adapter.features();
                expect(isActiveConnections()).toBe(true);
              });
            });

            describe("#get_all", () => {
              it("does not hold onto connections", async () => {
                expect(isActiveConnections()).toBe(false);
                await adapter.getAll();
                expect(isActiveConnections()).toBe(false);
              });

              it("does not release previously held connection", async () => {
                await Base.leaseConnection();
                expect(isActiveConnections()).toBe(true);
                await adapter.getAll();
                expect(isActiveConnections()).toBe(true);
              });
            });

            describe("#add / #remove / #clear", () => {
              it("does not hold onto connections", async () => {
                expect(isActiveConnections()).toBe(false);
                await adapter.add(feature);
                expect(isActiveConnections()).toBe(false);
                await adapter.remove(feature);
                expect(isActiveConnections()).toBe(false);
                await adapter.clear(feature);
                expect(isActiveConnections()).toBe(false);
              });

              it("does not release previously held connection", async () => {
                await Base.leaseConnection();
                expect(isActiveConnections()).toBe(true);
                await adapter.add(feature);
                expect(isActiveConnections()).toBe(true);
                await adapter.remove(feature);
                expect(isActiveConnections()).toBe(true);
                await adapter.clear(feature);
                expect(isActiveConnections()).toBe(true);
              });
            });

            describe("#get_multi", () => {
              it("does not hold onto connections", async () => {
                expect(isActiveConnections()).toBe(false);
                await adapter.getMulti([feature]);
                expect(isActiveConnections()).toBe(false);
              });

              it("does not release previously held connection", async () => {
                await Base.leaseConnection();
                expect(isActiveConnections()).toBe(true);
                await adapter.getMulti([feature]);
                expect(isActiveConnections()).toBe(true);
              });
            });

            describe("#enable/#disable boolean", () => {
              let gate: Gate;

              beforeEach(() => {
                gate = feature.gate("boolean")!;
              });

              it("does not hold onto connections", async () => {
                expect(isActiveConnections()).toBe(false);
                await adapter.enable(feature, gate, gate.wrap(true) as AdapterThing);
                expect(isActiveConnections()).toBe(false);
                await adapter.disable(feature, gate, gate.wrap(false) as AdapterThing);
                expect(isActiveConnections()).toBe(false);
              });

              it("does not release previously held connection", async () => {
                await Base.leaseConnection();
                expect(isActiveConnections()).toBe(true);
                await adapter.enable(feature, gate, gate.wrap(true) as AdapterThing);
                expect(isActiveConnections()).toBe(true);
                await adapter.disable(feature, gate, gate.wrap(false) as AdapterThing);
                expect(isActiveConnections()).toBe(true);
              });
            });

            describe("#enable/#disable set", () => {
              let gate: Gate;

              beforeEach(() => {
                gate = feature.gate("group")!;
              });

              it("does not hold onto connections", async () => {
                expect(isActiveConnections()).toBe(false);
                await adapter.enable(feature, gate, gate.wrap("admin") as AdapterThing);
                expect(isActiveConnections()).toBe(false);
                await adapter.disable(feature, gate, gate.wrap("admin") as AdapterThing);
                expect(isActiveConnections()).toBe(false);
              });

              it("does not release previously held connection", async () => {
                await Base.leaseConnection();
                expect(isActiveConnections()).toBe(true);
                await adapter.enable(feature, gate, gate.wrap("admin") as AdapterThing);
                expect(isActiveConnections()).toBe(true);
                await adapter.disable(feature, gate, gate.wrap("admin") as AdapterThing);
                expect(isActiveConnections()).toBe(true);
              });
            });
          });

          describe.skipIf(config.adapter === "sqlite3")("with read/write roles", () => {
            let abstractClass: typeof Base;
            let adapterWithRoles: ActiveRecord;

            beforeEach(async () => {
              class TestApplicationRecord extends Base {
                static {
                  this.abstractClass = true;
                }
              }

              await TestApplicationRecord.connectsTo({
                database: {
                  writing: config,
                  reading: config,
                },
              });

              class TestFeature extends TestApplicationRecord {
                static {
                  this.tableName = "flipper_features";
                  this.validates("key", { presence: true });
                }
              }

              class TestGate extends TestApplicationRecord {
                static {
                  this.tableName = "flipper_gates";
                }
              }

              abstractClass = TestApplicationRecord;
              adapterWithRoles = new ActiveRecord({
                featureClass: TestFeature as never,
                gateClass: TestGate as never,
              });
            });

            afterEach(async () => {
              await clearAllConnectionsBang();
            });

            it("can perform write operations when forced to reading role", async () => {
              await abstractClass.connectedTo({ role: "reading" }, async () => {
                const flipper = Flipper.new(adapterWithRoles);

                let feature = flipper.get("test_feature");
                await expect(feature.enable()).resolves.not.toThrow();
                expect(await feature.isEnabled()).toBe(true);
                await expect(feature.disable()).resolves.not.toThrow();
                expect(await feature.isEnabled()).toBe(false);

                feature = flipper.get("actor_test");
                const actor = { flipperId: 123 };
                await expect(feature.enableActor(actor)).resolves.not.toThrow();
                expect(await feature.isEnabled(actor)).toBe(true);
                await expect(feature.disableActor(actor)).resolves.not.toThrow();
                expect(await feature.isEnabled(actor)).toBe(false);

                feature = flipper.get("gate_test");
                await expect(feature.enablePercentageOfTime(50)).resolves.not.toThrow();
                await expect(feature.disablePercentageOfTime()).resolves.not.toThrow();
                await feature.enable();
                await expect(feature.remove()).resolves.not.toThrow();

                feature = flipper.get("expression_test");
                const expression = Flipper.property("plan").eq("premium");
                await expect(feature.enableExpression(expression)).resolves.not.toThrow();
                expect(await feature.expression()).toEqualRuby(expression);
                await expect(feature.disableExpression()).resolves.not.toThrow();
                expect(await feature.expression()).toBeNull();
              });
            });

            it("does not hold onto connections during write operations", async () => {
              clearActiveConnectionsBang();

              await abstractClass.connectedTo({ role: "reading" }, async () => {
                const flipper = Flipper.new(adapterWithRoles);
                const feature = flipper.get("connection_test");

                await feature.enable();
                expect(isActiveConnections()).toBe(false);
              });
            });
          });

          describe('requiring "flipper-active_record"', () => {
            beforeEach(async () => {
              Flipper.configuration = null;
              Flipper.instance = null;

              await silence(() => loadIseqEval(ADAPTER_FILE, true));
            });

            afterEach(() => {
              Adapters.ActiveRecord = ActiveRecord;
            });

            it("configures itself", () => {
              expect(Flipper.adapter.adapter).toBeInstanceOf(Adapters.ActiveRecord);
            });
          });
        });

        describe("with only prefixed tables created", () => {
          const subject = () => new ActiveRecord({ tablePrefix: "prefixed_" });

          beforeAll(createDatabase);

          beforeEach(async () => {
            await silence(async () => {
              await DatabaseTasks.purge(config);
              await (constantize("CreateFlipperTables") as typeof Migration).migrate("up");
              const connection = await Base.leaseConnection();
              await connection.renameTable("flipper_features", "prefixed_flipper_features");
              await connection.renameTable("flipper_gates", "prefixed_flipper_gates");
            });

            await ActiveRecord.Feature.resetColumnInformation();
            await ActiveRecord.Gate.resetColumnInformation();
          });

          afterAll(dropDatabase);

          aFlipperAdapter(subject);
          anAdapterThatStoresItsSyncVersion(subject);
        });

        describe("without tables created", () => {
          beforeAll(createDatabase);

          beforeEach(async () => {
            await Base.establishConnection(config);
          });

          afterEach(async () => {
            await (await Base.leaseConnection()).close();
            Adapters.ActiveRecord = ActiveRecord;
          });

          afterAll(dropDatabase);

          it("does not raise an error", async () => {
            Flipper.configuration = null;
            Flipper.instance = null;

            await silence(async () => {
              await expect(
                (async () => {
                  await loadIseqEval(ADAPTER_FILE, true);
                  new Adapters.ActiveRecord();
                })(),
              ).resolves.not.toThrow();
            });
          });
        });
      },
    );
  }

  it("builds before anything else has loaded ActiveRecord::Base", async () => {
    const [, stderr, status] = await capture3(`
      import { ActiveRecord } from ${JSON.stringify(ADAPTER_FILE)};

      new ActiveRecord();
    `);

    expect(status.isSuccess(), stderr).toBeTruthy();
  }, 60_000);

  it("builds prefixed models when ActiveRecord::Base has a record validator", async () => {
    const [, stderr, status] = await capture3(`
      import { Validator } from "@blazetrails/activemodel";
      import { onLoad } from "@blazetrails/activesupport";
      class AlwaysValid extends Validator {
        validate(_record) {}
      }
      onLoad("active_record", (base) => base.validatesWith(AlwaysValid));
      const { ActiveRecord } = await import(${JSON.stringify(ADAPTER_FILE)});

      new ActiveRecord({ tablePrefix: "prefixed_" });
    `);

    expect(status.isSuccess(), stderr).toBeTruthy();
  }, 60_000);
});
