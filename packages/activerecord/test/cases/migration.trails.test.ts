import { describe, it, expect } from "vitest";
import { excBacktraceLocations } from "@blazetrails/ruby-compat/backtrace-location";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { ArgumentError } from "@blazetrails/activemodel";
import { Migrator } from "../../lib/index.js";
import type { MigrationProxy } from "../../lib/migration.js";
import { Current, Migration, IllegalMigrationNameError } from "../../lib/migration.js";
import { DefaultStrategy } from "../../lib/migration/default-strategy.js";
import { Base } from "../../lib/base.js";
import { RecordNotUnique } from "../../lib/errors.js";
import { SchemaMigration } from "../../lib/schema-migration.js";
import { InternalMetadata } from "../../lib/internal-metadata.js";
import { adapterType } from "../support/test-adapter.js";
import { HashConfig } from "../../lib/database-configurations/hash-config.js";
import { PoolConfig } from "../../lib/connection-adapters/pool-config.js";
import { ConnectionPool } from "../../lib/connection-adapters/abstract/connection-pool.js";
import { assertQueriesCount } from "../../lib/testing/query-assertions.js";
import { AbstractAdapter } from "../../lib/connection-adapters/abstract-adapter.js";
import type { AbstractAdapter as DatabaseAdapter } from "../../lib/connection-adapters/abstract-adapter.js";
import { Table } from "../../lib/connection-adapters/abstract/schema-definitions.js";
import { fixtures } from "../support/use-fixtures.js";
import { anonymousMigration } from "../support/anonymous-migration.js";
import { migrationProxy } from "../support/migration-proxy.js";
import { currentAdapter } from "../support/adapter-helper.js";
import { migrationStrategy, setMigrationStrategy } from "../../lib/active-record.js";

describe("MigrationTest", () => {
  fixtures({}, { useTransactionalTests: false });

  it("migrate runs a change-only migration in both directions", async () => {
    class ChangeOnly extends Migration.Current {
      directions: string[] = [];
      override write(): void {}
      async change(): Promise<void> {
        this.directions.push(this.isReverting() ? "down" : "up");
      }
    }
    const m = new ChangeOnly();
    await m.migrate("up");
    await m.migrate("down");
    expect(m.directions).toEqual(["up", "down"]);
  });

  it("copy writes a migration holding non-ASCII text byte for byte", async () => {
    const root = Dir.mktmpdir();
    try {
      FileUtils.mkdirP(`${root}/from`);
      const source = '// なまえ\nexport class AddNames { static label = "é"; }\n';
      File.write(`${root}/from/1_add_names.ts`, source);
      const [copied] = await Migration.copy(`${root}/to`, { büro: `${root}/from` });
      expect(File.read(copied.filename)).toBe(
        `// This migration comes from büro (originally 1)\n${source}`,
      );
    } finally {
      FileUtils.rmRf(root);
    }
  });

  it("reversible runs a dir.up / dir.down block in line, before the statements after it", async () => {
    class InLine extends Migration.Current {
      ran: string[] = [];
      override write(): void {}
      async change(): Promise<void> {
        await this.reversible(async (dir) => {
          this.ran.push("before");
          await dir.up(async () => {
            this.ran.push("up");
          });
          await dir.down(async () => {
            this.ran.push("down");
          });
          this.ran.push("after");
        });
      }
    }
    const m = new InLine();
    await m.migrate("up");
    expect(m.ran).toEqual(["before", "up", "after"]);
    m.ran = [];
    await m.migrate("down");
    expect(m.ran).toEqual(["before", "down", "after"]);
  });

  it("migration.connection checks a connection out when none is leased, as migration_connection does", async () => {
    class M extends Migration.Current {
      async up() {}
      async down() {}
    }
    const m = new M();
    Base.releaseConnection();
    try {
      expect(Base.connectionPool().activeConnection).toBeNull();
      const conn = await m.connection;
      expect(conn).toBeInstanceOf(AbstractAdapter);
      expect(Base.connectionPool().activeConnection).toBe(conn);
    } finally {
      await Base.leaseConnection();
    }
  });

  it("migration.connection makes the threaded lease permanent, as migration_connection does", async () => {
    class M extends Migration.Current {
      async up() {}
      async down() {}
    }
    const m = new M();
    Base.releaseConnection();
    try {
      const conn = await Base.withConnection(async (connection) => {
        expect(await m.connection).toBe(connection);
        return connection;
      });
      expect(Base.connectionPool().activeConnection).toBe(conn);
    } finally {
      await Base.leaseConnection();
    }
  });

  it("migration.connection returns _connectionOverride when set", async () => {
    class M extends Migration.Current {
      async up() {}
      async down() {}
    }
    const m = new M();
    const internals = m as unknown as {
      _connectionOverride?: DatabaseAdapter;
      _poolOverride?: unknown;
    };
    const baseAdapter = await Base.leaseConnection();
    const basePool = Base.connectionPool();
    const config = basePool.dbConfig;
    const dbConfig = new HashConfig(config.envName, config.name, {
      ...config.configurationHash,
      maxConnections: 1,
    });
    const overridePool = new ConnectionPool(new PoolConfig(Base, dbConfig, "writing", "default"));
    const override = await overridePool.leaseConnection();
    const poolOverridePool = new ConnectionPool(
      new PoolConfig(Base, dbConfig, "writing", "default"),
    );
    const poolOverride = await poolOverridePool.leaseConnection();
    try {
      expect(await m.connection).toBe(baseAdapter);
      internals._connectionOverride = override;
      expect(m.connection).toBe(override);
      expect(m.connectionPool).toBe(basePool);
      delete internals._connectionOverride;
      expect(await m.connection).toBe(baseAdapter);
      internals._poolOverride = poolOverride;
      expect(m.connectionPool).toBe(poolOverride);
      expect(await m.connection).toBe(baseAdapter);
      delete internals._poolOverride;
      expect(m.connectionPool).toBe(basePool);
    } finally {
      for (const pool of [overridePool, poolOverridePool]) {
        pool.releaseConnection();
        await pool.disconnectBang();
      }
    }
  });

  it("migration context with async migration() proxy", async () => {
    const adapter = await Base.leaseConnection();
    await new SchemaMigration(adapter.pool).dropTable();
    const migrations: MigrationProxy[] = [
      migrationProxy({
        version: 1,
        name: "AsyncFirst",
        migration: async () => anonymousMigration("AsyncFirst", 1),
      }),
    ];
    const migrator = new Migrator(
      "up",
      migrations,
      new SchemaMigration(adapter.pool),
      new InternalMetadata(adapter.pool),
    );
    await migrator.migrate();
    expect(await migrator.currentVersion()).toBe(1);
  });

  it("a failed migration's error carries the rescued exception's backtrace and cause", async () => {
    const adapter = await Base.leaseConnection();
    await new SchemaMigration(adapter.pool).dropTable();
    const failure = new Error("boom");
    const migrator = new Migrator(
      "up",
      [
        migrationProxy({
          version: 1,
          name: "Failing",
          migration: () =>
            anonymousMigration("Failing", 1, async () => {
              throw failure;
            }),
        }),
      ],
      new SchemaMigration(adapter.pool),
      new InternalMetadata(adapter.pool),
    );

    const error = (await migrator.migrate().catch((e: unknown) => e)) as Error;
    expect(error).toBeInstanceOf(StandardError);
    expect(error.message).toContain("all later migrations canceled:\n\nboom");
    expect(error.cause).toBe(failure);
    expect(excBacktraceLocations(error)!.map(String)).toEqual(
      excBacktraceLocations(failure)!.map(String),
    );
    expect(error.stack).toContain("migration.trails.test.ts");
  });

  it("columnExists forwards type and columnOptionsKeys to the adapter", async () => {
    const conn = await Base.leaseConnection();
    expect(await conn.columnExists("people", "first_name")).toBe(true);
    expect(await conn.columnExists("people", "first_name", "string")).toBe(true);
    expect(await conn.columnExists("people", "first_name", "integer")).toBe(false);
    expect(await conn.columnExists("people", "first_name", "string", { null: false })).toBe(true);
    expect(await conn.columnExists("people", "first_name", "string", { null: true })).toBe(false);
  });

  it("IllegalMigrationNameError message matches Rails", () => {
    expect(new IllegalMigrationNameError("bad name!").message).toBe(
      "Illegal name for migration file: bad name!\n\t(only lower case letters, numbers, and '_' allowed).",
    );
    expect(new IllegalMigrationNameError().message).toBe("Illegal name for migration.");
  });

  it("verbose is shared between the class and its instances", async () => {
    const verboseWas = Migration.verbose;
    try {
      class Quiet extends Migration.Current {}
      const instance = new (class extends Migration.Current {})();

      Migration.verbose = false;
      expect(instance.verbose).toBe(false);
      expect(Quiet.verbose).toBe(false);

      instance.verbose = true;
      expect(Migration.verbose).toBe(true);

      let seen: boolean | undefined;
      await instance.suppressMessages(async () => {
        seen = Migration.verbose;
      });
      expect(seen).toBe(false);
      expect(Migration.verbose).toBe(true);
    } finally {
      Migration.verbose = verboseWas;
    }
  });
  it("changeTable yields the adapter's updateTableDefinition result", async () => {
    class AdapterTable extends Table {}
    const seen: unknown[] = [];
    class M extends Migration.Current {}
    const m = new M();
    const connection = {
      quoteColumnName: (n: string) => n,
      quoteTableName: (n: string) => n,
      quoteDefaultExpression: (v: unknown) => String(v),
      updateTableDefinition(tableName: string, base: unknown) {
        seen.push([tableName, base]);
        return new AdapterTable(tableName, base as never);
      },
      async changeTable(
        tableName: string,
        _options: object,
        fn: (t: Table) => void | Promise<void>,
      ): Promise<void> {
        await fn(this.updateTableDefinition(tableName, this));
      },
    };
    (m as unknown as { _connectionOverride: unknown })._connectionOverride = connection;

    let yielded: unknown;
    await m.changeTable("people", {}, (t) => {
      yielded = t;
    });

    expect(yielded).toBeInstanceOf(AdapterTable);
    expect(seen).toEqual([["people", connection]]);
  });

  it("migration that fails to load escapes the canceled message", async () => {
    const adapter = await Base.leaseConnection();
    const loadError = new Error("uninitialized constant MigThatFailsToLoad");
    const proxy: MigrationProxy = migrationProxy({
      version: 102,
      name: "MigThatFailsToLoad",
      migration: () => Promise.reject(loadError),
    });
    const migrator = new Migrator(
      "up",
      [proxy],
      new SchemaMigration(adapter.pool),
      new InternalMetadata(adapter.pool),
    );
    let err!: Error;
    try {
      await migrator.migrate();
    } catch (e) {
      err = e as Error;
    }
    expect(err).toBe(loadError);
    const versions = [...(await migrator.migrated())];
    expect(versions).not.toContain(102);
  });
});

describe("Migration#createTable id option type", () => {
  it("accepts every Rails-valid id type the schema dumper emits", () => {
    type CreateTableOptions = Extract<Parameters<Migration["createTable"]>[1], { id?: unknown }>;

    const bigint: CreateTableOptions = { id: "bigint" };
    const integer: CreateTableOptions = { id: "integer" };
    const uuid: CreateTableOptions = { id: "uuid" };
    const hash: CreateTableOptions = { id: { type: "string", limit: 36 } };

    expect([bigint.id, integer.id, uuid.id, hash.id]).toEqual([
      "bigint",
      "integer",
      "uuid",
      { type: "string", limit: 36 },
    ]);
  });

  describe("execution strategy", () => {
    class StrategyMigration extends Migration.Current {
      override get connection(): DatabaseAdapter {
        return { createTable: () => "hi mom!" } as unknown as DatabaseAdapter;
      }
      async up(): Promise<void> {}
      async down(): Promise<void> {}
    }

    it("memoizes the configured strategy, constructed with the migration", () => {
      const migration = new StrategyMigration();
      expect(migration.executionStrategy).toBeInstanceOf(DefaultStrategy);
      expect(migration.executionStrategy).toBe(migration.executionStrategy);
    });

    it("uses the class configured on Base.migrationStrategy", async () => {
      class CustomStrategy extends DefaultStrategy {}
      const previous = migrationStrategy();
      setMigrationStrategy(CustomStrategy);
      try {
        const migration = new StrategyMigration();
        const strategy = migration.executionStrategy as CustomStrategy;
        expect(strategy).toBeInstanceOf(CustomStrategy);
        expect(await strategy.methodMissing("createTable")).toBe("hi mom!");
      } finally {
        setMigrationStrategy(previous);
      }
    });

    it("asks the leased connection itself while migration.connection is a promise", async () => {
      const connection = (await Base.leaseConnection()) as unknown as Record<string, unknown>;
      const migration = new (class extends Migration.Current {})();
      expect(migration.connection).toBeInstanceOf(Promise);
      connection.onlyOnThisConnection = () => "hi mom!";
      try {
        expect(rbObjRespondTo(migration, "onlyOnThisConnection")).toBe(true);
        expect(rbObjRespondTo(migration, "nopeNotHere")).toBe(false);
      } finally {
        delete connection.onlyOnThisConnection;
      }
    });

    it("forwards unknown calls through the strategy to the connection", async () => {
      const migration = new StrategyMigration();
      const strategy = migration.executionStrategy as DefaultStrategy;
      expect(strategy.respondToMissing("createTable")).toBe(true);
      expect(strategy.respondToMissing("nopeNotHere")).toBe(false);
      expect(await strategy.methodMissing("createTable")).toBe("hi mom!");
      await expect(migration.methodMissing("nopeNotHere")).rejects.toThrow(NoMethodError);
    });

    it("sends a class-level call to the nearest delegate", async () => {
      await expect(StrategyMigration.methodMissing("nopeNotHere")).rejects.toThrow(NoMethodError);
    });

    it("raises NoMethodError for nil when there is no delegate", () => {
      const previous = Migration.delegate;
      Migration.delegate = null;
      try {
        const send = () => StrategyMigration.methodMissing("nopeNotHere");
        expect(send).toThrow(NoMethodError);
        expect(send).toThrow("undefined method 'nopeNotHere' for nil");
      } finally {
        Migration.delegate = previous;
      }
    });

    class RecordingMigration extends Migration.Current {
      calls: [string, unknown[]][] = [];
      lines: string[] = [];
      revertable = false;
      override get connection(): DatabaseAdapter {
        const record =
          (name: string) =>
          (...args: unknown[]) => {
            this.calls.push([name, args]);
            return name;
          };
        const conn: Record<string, unknown> = {
          createTable: record("createTable"),
          renameTable: record("renameTable"),
          removeForeignKey: record("removeForeignKey"),
          removeColumn: record("removeColumn"),
          execute: record("execute"),
        };
        if (this.revertable) conn["revert"] = () => undefined;
        return conn as unknown as DatabaseAdapter;
      }
      override write(text = ""): void {
        this.lines.push(text);
      }
      async up(): Promise<void> {}
      async down(): Promise<void> {}
    }

    const withTableNameAffixes = async (fn: () => Promise<void>): Promise<void> => {
      const savedPrefix = Base.tableNamePrefix;
      const savedSuffix = Base.tableNameSuffix;
      Base.tableNamePrefix = "p_";
      Base.tableNameSuffix = "_s";
      try {
        await fn();
      } finally {
        Base.tableNamePrefix = savedPrefix;
        Base.tableNameSuffix = savedSuffix;
      }
    };

    it("announces and times the dispatched statement", async () => {
      const migration = new RecordingMigration();
      const verboseWas = Migration.verbose;
      Migration.verbose = true;
      try {
        await migration.methodMissing("createTable", "widgets", { id: false });
      } finally {
        Migration.verbose = verboseWas;
      }
      expect(migration.lines[0]).toBe('-- createTable("widgets", {:id=>false})');
      expect(migration.lines[1]).toMatch(/^ {3}-> \d+\.\d{4}s$/);
    });

    const announce = async (name: string, ...args: unknown[]): Promise<string> => {
      const migration = new RecordingMigration();
      const verboseWas = Migration.verbose;
      Migration.verbose = true;
      try {
        await migration.methodMissing(name, ...args);
      } finally {
        Migration.verbose = verboseWas;
      }
      return migration.lines[0];
    };

    it("announces a no-argument call with Ruby's nil last argument", async () => {
      expect(await announce("createTable")).toBe("-- createTable(nil)");
    });

    it("forwards only the arguments the caller passed", async () => {
      const migration = new RecordingMigration();
      const verboseWas = Migration.verbose;
      Migration.verbose = true;
      try {
        // eslint-disable-next-line blazetrails/require-table-teardown -- RecordingMigration's connection is a fake recorder; no table is created.
        await migration.createTable("widgets");
      } finally {
        Migration.verbose = verboseWas;
      }
      expect(migration.lines[0]).toBe('-- createTable("widgets")');
      expect(migration.calls[0]).toEqual(["createTable", ["widgets"]]);
    });

    it("does not announce the positional placeholder an options-only overload expands", async () => {
      const migration = new RecordingMigration();
      const verboseWas = Migration.verbose;
      Migration.verbose = true;
      try {
        await migration.removeColumn("widgets", "name", { ifExists: true });
      } finally {
        Migration.verbose = verboseWas;
      }
      expect(migration.lines[0]).toBe('-- removeColumn("widgets", "name", {:ifExists=>true})');
      expect(migration.calls[0]).toEqual([
        "removeColumn",
        ["widgets", "name", undefined, { ifExists: true }],
      ]);
    });

    it("announces a non-Hash object last argument through inspect", async () => {
      expect(await announce("execute", "SELECT 1", Temporal.PlainDate.from("2024-01-01"))).toBe(
        '-- execute("SELECT 1", 2024-01-01)',
      );
    });

    it("drops internal options and renders the rest Ruby-inspect style", async () => {
      expect(await announce("createTable", "widgets", { _uses_legacy_table_name: true })).toBe(
        '-- createTable("widgets")',
      );
      expect(await announce("createTable", "widgets", { id: false, force: "cascade" })).toBe(
        '-- createTable("widgets", {:id=>false, :force=>"cascade"})',
      );
    });

    it("rewrites the first argument through properTableName", async () => {
      await withTableNameAffixes(async () => {
        const migration = new RecordingMigration();
        await migration.methodMissing("createTable", "widgets", { id: false });
        expect(migration.calls).toEqual([["createTable", ["p_widgets_s", { id: false }]]]);
      });
    });

    it("rewrites the second argument for renameTable and non-Hash removeForeignKey", async () => {
      await withTableNameAffixes(async () => {
        const migration = new RecordingMigration();
        await migration.methodMissing("renameTable", "widgets", "gadgets");
        await migration.methodMissing("removeForeignKey", "widgets", "gadgets");
        await migration.removeForeignKey("widgets", undefined, { column: "gadget_id" });
        await migration.removeForeignKey("widgets", null, { column: "gadget_id" });
        expect(migration.calls).toEqual([
          ["renameTable", ["p_widgets_s", "p_gadgets_s"]],
          ["removeForeignKey", ["p_widgets_s", "p_gadgets_s"]],
          ["removeForeignKey", ["p_widgets_s", undefined, { column: "gadget_id" }]],
          ["removeForeignKey", ["p_widgets_s", null, { column: "gadget_id" }]],
        ]);
      });
    });

    it("leaves execute and no-argument calls untouched", async () => {
      await withTableNameAffixes(async () => {
        const migration = new RecordingMigration();
        await migration.methodMissing("execute", "SELECT 1");
        await migration.methodMissing("createTable");
        expect(migration.calls).toEqual([
          ["execute", ["SELECT 1"]],
          ["createTable", []],
        ]);
      });
    });

    it("skips the rewriting when the connection responds to revert", async () => {
      await withTableNameAffixes(async () => {
        const migration = new RecordingMigration();
        migration.revertable = true;
        await migration.methodMissing("createTable", "widgets");
        expect(migration.calls).toEqual([["createTable", ["widgets"]]]);
      });
    });
  });
});

describe("Schema.verbose", () => {
  it("reads and writes the same state as the inherited Migration.verbose", async () => {
    const { Schema } = await import("../../lib/schema.js");
    const was = Migration.verbose;
    try {
      Schema.verbose = false;
      expect(Migration.verbose).toBe(false);
      Migration.verbose = true;
      expect(Schema.verbose).toBe(true);
    } finally {
      Migration.verbose = was;
    }
  });
});

describe("createTable force + ifNotExists key presence", () => {
  it("raises when ifNotExists is present but false", async () => {
    const adapter = await Base.leaseConnection();
    // eslint-disable-next-line blazetrails/require-table-teardown
    const create = adapter.createTable("things", { force: true, ifNotExists: false });
    await expect(create).rejects.toThrow(ArgumentError);
  });
});

describe("Migration#removeColumns forwards to the connection", () => {
  it("emits the same single statement the connection path does", async () => {
    const connection = await Base.leaseConnection();
    try {
      await connection.createTable("my_table", { force: true }, (t) => {
        t.integer("col_one");
        t.integer("col_two");
      });

      const mig = new (class extends Migration.Current {
        override write(): void {}
      })();

      const expectedQueryCount = adapterType === "sqlite" ? 14 : 1;
      await assertQueriesCount(expectedQueryCount, async () => {
        await mig.removeColumns("my_table", "col_one", "col_two");
      });

      const columns = (await connection.columns("my_table")).map((c) => c.name);
      expect(columns).toEqual(["id"]);
    } finally {
      await connection.dropTable("my_table", { ifExists: true });
    }
  });

  it("run constructs each migration class in order and revert reverses them", async () => {
    const order: string[] = [];
    class RunOrderA extends Migration.Current {
      override write(): void {}
      async change(): Promise<void> {
        order.push(`A:${this.isReverting() ? "down" : "up"}`);
      }
    }
    class RunOrderB extends Migration.Current {
      override write(): void {}
      async change(): Promise<void> {
        order.push(`B:${this.isReverting() ? "down" : "up"}`);
      }
    }
    const host = new (class extends Migration.Current {
      override write(): void {}
    })();

    await host.run(RunOrderA, RunOrderB);
    expect(order).toEqual(["A:up", "B:up"]);

    order.length = 0;
    await host.revert(RunOrderA, RunOrderB);
    expect(order).toEqual(["B:down", "A:down"]);
  });

  it("Current passes each yielded table definition through compatibleTableDefinition", async () => {
    const seen: unknown[] = [];
    const wrapped = { wrapped: true };
    class Compat extends Current {
      override write(): void {}
      override compatibleTableDefinition<T>(t: T): T {
        seen.push(t);
        return wrapped as T;
      }
    }
    const connection = await Base.leaseConnection();
    const migration = new Compat();
    migration.connection = connection;
    try {
      const yielded: unknown[] = [];
      await migration.createTable("testings", (t) => {
        yielded.push(t);
      });
      await migration.changeTable("testings", {}, (t) => {
        yielded.push(t);
      });
      await migration.changeTable("testings", {}, (t) => {
        yielded.push(t);
      });
      await migration.createTable("more_testings", undefined, (t) => {
        yielded.push(t);
      });
      expect(seen).toHaveLength(4);
      expect(yielded).toEqual([wrapped, wrapped, wrapped, wrapped]);
    } finally {
      await connection.dropTable("testings", "more_testings", { ifExists: true });
    }
  });
});

describe("Migration::Compatibility::V7_0#renameTable", () => {
  fixtures({}, { useTransactionalTests: false });

  it("hands the legacy options to the adapter, which skips validate_table_length!", async () => {
    const connection = await Base.leaseConnection();
    const longTableName = "a".repeat(connection.tableNameLength() + 1);
    await connection.createTable("more_testings");
    const migration = new (class extends Migration.get(7.0) {
      override write(): void {}
      async up(): Promise<void> {
        await this.renameTable("more_testings", longTableName);
      }
    })();
    migration.connection = connection;
    try {
      if (adapterType === "mysql") {
        await expect(migration.migrate("up")).rejects.toThrow(
          new RegExp(`'${longTableName}'`, "i"),
        );
      } else {
        await migration.migrate("up");
        expect(await connection.tableExists(longTableName)).toBe(true);
        expect(await connection.tableExists("more_testings")).toBe(false);
      }
    } finally {
      await connection.dropTable("more_testings").catch(() => null);
      await connection.dropTable(longTableName).catch(() => null);
    }
  });
});

describe("Migration#formatArguments", () => {
  it("inspects the trailing options hash with Symbol keys and drops internal options", () => {
    const m = new Migration();
    expect(m.formatArguments(["posts", { force: true, _skipValidateOptions: true }])).toBe(
      '"posts", {:force=>true}',
    );
    expect(m.formatArguments(["posts", { _skipValidateOptions: true }])).toBe('"posts"');
  });

  it("say_with_time reports rows for an Integer result only", async () => {
    class Recording extends Migration.Current {
      lines: string[] = [];
      override write(text = ""): void {
        this.lines.push(text);
      }
    }
    const integer = new Recording();
    expect(await integer.sayWithTime("work", async () => 3)).toBe(3);
    expect(integer.lines[0]).toBe("-- work");
    expect(integer.lines[1]).toMatch(/^ {3}-> \d+\.\d{4}s$/);
    expect(integer.lines[2]).toBe("   -> 3 rows");

    const float = new Recording();
    expect(await float.sayWithTime("work", async () => 1.5)).toBe(1.5);
    expect(float.lines).toHaveLength(2);
  });
});

describe("Migration index forwarders", () => {
  async function withTestings(body: () => Promise<void>): Promise<void> {
    await (
      await Base.leaseConnection()
    ).createTable("testings", { force: true }, (t) => {
      t.string("foo", { limit: 100 });
      t.string("bar", { limit: 100 });
    });
    try {
      await body();
    } finally {
      await (await Base.leaseConnection()).dropTable("testings", { ifExists: true });
    }
  }

  it("removeIndex with ifExists does not raise for a missing index", async () => {
    await withTestings(async () => {
      const mig = new (class extends Migration.Current {})();
      await mig.addIndex("testings", "foo");
      await mig.removeIndex("testings", "foo");

      await expect(mig.removeIndex("testings", "foo")).rejects.toThrow(ArgumentError);

      await mig.removeIndex("testings", "foo", { ifExists: true });
    });
  });

  it("removeIndex by name with ifExists removes the index", async () => {
    await withTestings(async () => {
      const mig = new (class extends Migration.Current {})();
      await mig.addIndex("testings", ["foo"], { name: "foo" });

      expect(await mig.indexExists("testings", "foo", { name: "foo" })).toBe(true);

      await mig.removeIndex("testings", { name: "foo", ifExists: true });

      expect(await mig.indexExists("testings", "foo", { name: "foo" })).toBe(false);
    });
  });

  it("removeIndex by a column array with ifExists keeps a non-matching index", async () => {
    await withTestings(async () => {
      const mig = new (class extends Migration.Current {})();
      await mig.addIndex("testings", ["foo"], { name: "foo" });

      expect(await mig.indexExists("testings", "foo", { name: "foo" })).toBe(true);

      await mig.removeIndex("testings", { column: ["foo", "bar"], ifExists: true });

      expect(await mig.indexExists("testings", "foo", { name: "foo" })).toBe(true);
      expect(await mig.indexExists("testings", ["foo", "bar"], { name: "foo" })).toBe(false);
    });
  });
});

describe.runIf(currentAdapter("PostgreSQLAdapter"))(
  "Migration index forwarders (PostgreSQL)",
  () => {
    fixtures({}, { useTransactionalTests: false });
    it("addIndex concurrently leaves an invalid index after a unique violation", async () => {
      const conn = await Base.leaseConnection();
      await conn.dropTable("ex", { ifExists: true });
      await conn.createTable("ex", { force: true }, (t) => {
        t.integer("number");
      });
      try {
        await conn.execQuery("INSERT INTO ex (number) VALUES (1), (1)");
        const mig = new (class extends Migration.Current {})();

        let error: unknown;
        try {
          await mig.addIndex("ex", "number", {
            unique: true,
            algorithm: "concurrently",
            name: "invalid_index",
          });
        } catch (e) {
          error = e;
        }
        expect(error).toBeInstanceOf(RecordNotUnique);

        expect(await mig.indexExists("ex", "number", { name: "invalid_index" })).toBe(true);
        expect(await mig.indexExists("ex", "number", { name: "invalid_index", valid: true })).toBe(
          false,
        );
        expect(await mig.indexExists("ex", "number", { name: "invalid_index", valid: false })).toBe(
          true,
        );
      } finally {
        await conn.dropTable("ex", { ifExists: true });
      }
    });
  },
);
