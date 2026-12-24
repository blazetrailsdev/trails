import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Base } from "../../../lib/base.js";
import { currentRole } from "../../../lib/core.js";
import { ConnectionNotDefined } from "../../../lib/errors.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { fixtures } from "../../support/use-fixtures.js";
import { inMemoryDb } from "../../support/adapter-helper.js";
import { Person } from "../../models/person.js";
import { getEnv } from "@blazetrails/activesupport";
import { assertNothingRaised } from "@blazetrails/activesupport/testing/assertions";

describe("ConnectionHandlersShardingDbTest", () => {
  let prevConfigs: ReturnType<typeof Base.configurations>;

  const { self } = fixtures(["people"], { useTransactionalTests: false });

  let shardKeysWas: typeof Base._shardKeys;

  beforeEach(() => {
    shardKeysWas = Base._shardKeys;
  });

  afterEach(async () => {
    await self().cleanUpConnectionHandler();
    Base._shardKeys = shardKeysWas;
  });

  it.skipIf(inMemoryDb())(
    "establishing a connection in connected to block uses current role and shard",
    async () => {
      await Base.connectedTo({ role: "writing", shard: "shard_one" }, async () => {
        const dbConfig = Base.configurations().configsFor({ envName: "arunit", name: "primary" });
        await Base.establishConnection(dbConfig);
        await assertNothingRaised(() => Person.first());

        expect(
          [
            ...(Base.connectionHandler as any).getPoolManager("ActiveRecord::Base").shardNames,
          ].sort(),
        ).toEqual(["default", "shard_one"]);
      });
    },
  );
  it.skipIf(inMemoryDb())("establish connection using 3 levels config", async () => {
    const previousEnv = getEnv("TRAILS_ENV");
    setEnv("TRAILS_ENV", "default_env");

    const config = {
      default_env: {
        primary: { adapter: "sqlite3", database: "test/db/primary.sqlite3" },
        primary_shard_one: { adapter: "sqlite3", database: "test/db/primary_shard_one.sqlite3" },
      },
    };
    prevConfigs = Base.configurations();
    Base.configurations(config);
    try {
      await Base.connectsTo({
        shards: {
          default: { writing: ":primary", reading: ":primary" },
          shard_one: { writing: ":primary_shard_one", reading: ":primary_shard_one" },
        },
      });

      const basePool = Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base");
      const defaultPool = Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base", {
        shard: "default",
      });

      expect(
        (Base.connectionHandler as any).getPoolManager("ActiveRecord::Base")!.shardNames,
      ).toEqual(["default", "shard_one"]);
      expect(basePool).toBe(defaultPool);
      expect(defaultPool!.dbConfig.database).toBe("test/db/primary.sqlite3");
      expect(defaultPool!.dbConfig.name).toBe("primary");

      const shardOnePool = Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base", {
        shard: "shard_one",
      });
      expect(shardOnePool).not.toBeUndefined();
      expect(shardOnePool!.dbConfig.database).toBe("test/db/primary_shard_one.sqlite3");
      expect(shardOnePool!.dbConfig.name).toBe("primary_shard_one");
    } finally {
      Base.configurations(prevConfigs);
      await Base.establishConnection(":arunit");
      setEnv("TRAILS_ENV", previousEnv);
    }
  });
  it.skipIf(inMemoryDb())(
    "establish connection using 3 levels config with shards and replica",
    async () => {
      const previousEnv = getEnv("TRAILS_ENV");
      setEnv("TRAILS_ENV", "default_env");

      const config = {
        default_env: {
          primary: { adapter: "sqlite3", database: "test/db/primary.sqlite3" },
          primary_replica: {
            adapter: "sqlite3",
            database: "test/db/primary.sqlite3",
            replica: true,
          },
          primary_shard_one: {
            adapter: "sqlite3",
            database: "test/db/primary_shard_one.sqlite3",
          },
          primary_shard_one_replica: {
            adapter: "sqlite3",
            database: "test/db/primary_shard_one.sqlite3",
            replica: true,
          },
        },
      };
      prevConfigs = Base.configurations();
      Base.configurations(config);
      try {
        await Base.connectsTo({
          shards: {
            default: { writing: ":primary", reading: ":primary_replica" },
            shard_one: { writing: ":primary_shard_one", reading: ":primary_shard_one_replica" },
          },
        });

        const defaultWritingPool = Base.connectionHandler.retrieveConnectionPool(
          "ActiveRecord::Base",
          {
            shard: "default",
          },
        );
        const baseWritingPool = Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base");
        expect(baseWritingPool).toBe(defaultWritingPool);
        expect(defaultWritingPool!.dbConfig.database).toBe("test/db/primary.sqlite3");
        expect(defaultWritingPool!.dbConfig.name).toBe("primary");

        const defaultReadingPool = Base.connectionHandler.retrieveConnectionPool(
          "ActiveRecord::Base",
          {
            role: "reading",
            shard: "default",
          },
        );
        const baseReadingPool = Base.connectionHandler.retrieveConnectionPool(
          "ActiveRecord::Base",
          {
            role: "reading",
          },
        );
        expect(baseReadingPool).toBe(defaultReadingPool);
        expect(defaultReadingPool!.dbConfig.database).toBe("test/db/primary.sqlite3");
        expect(defaultReadingPool!.dbConfig.name).toBe("primary_replica");

        const shardOneWritingPool = Base.connectionHandler.retrieveConnectionPool(
          "ActiveRecord::Base",
          {
            shard: "shard_one",
          },
        );
        expect(shardOneWritingPool).not.toBeUndefined();
        expect(shardOneWritingPool!.dbConfig.database).toBe("test/db/primary_shard_one.sqlite3");
        expect(shardOneWritingPool!.dbConfig.name).toBe("primary_shard_one");

        const shardOneReadingPool = Base.connectionHandler.retrieveConnectionPool(
          "ActiveRecord::Base",
          {
            role: "reading",
            shard: "shard_one",
          },
        );
        expect(shardOneReadingPool).not.toBeUndefined();
        expect(shardOneReadingPool!.dbConfig.database).toBe("test/db/primary_shard_one.sqlite3");
        expect(shardOneReadingPool!.dbConfig.name).toBe("primary_shard_one_replica");
      } finally {
        Base.configurations(prevConfigs);
        await Base.establishConnection(":arunit");
        setEnv("TRAILS_ENV", previousEnv);
      }
    },
  );

  it.skipIf(inMemoryDb())(
    "establish connection using 3 levels config with integer keys",
    async () => {
      class IntegerKeysBase extends Base {
        static override abstractClass = true;
      }
      const previousEnv = getEnv("TRAILS_ENV");
      setEnv("TRAILS_ENV", "default_env");
      const defaultShardWas = Base.defaultShard;
      Base.defaultShard = 0;

      const config = {
        default_env: {
          primary: { adapter: "sqlite3", database: "test/db/primary.sqlite3" },
          primary_shard_one: { adapter: "sqlite3", database: "test/db/primary_shard_one.sqlite3" },
          primary_shard_one_replica: {
            adapter: "sqlite3",
            database: "test/db/primary_shard_one_replica.sqlite3",
            replica: true,
          },
        },
      };
      prevConfigs = Base.configurations();
      Base.configurations(config);
      try {
        await IntegerKeysBase.connectsTo({
          shards: new Map([
            [0, { writing: ":primary", reading: ":primary" }],
            [1, { writing: ":primary_shard_one", reading: ":primary_shard_one_replica" }],
          ]),
        });

        const connectionDescriptionName = IntegerKeysBase.name;
        const basePool = Base.connectionHandler.retrieveConnectionPool(connectionDescriptionName);
        const defaultPool = Base.connectionHandler.retrieveConnectionPool(
          connectionDescriptionName,
          {
            shard: 0,
          },
        );

        expect(
          Base.connectionHandler["getPoolManager"](connectionDescriptionName)!.shardNames,
        ).toEqual([0, 1]);
        expect(basePool).toBe(defaultPool);
        expect(defaultPool!.dbConfig.database).toBe("test/db/primary.sqlite3");
        expect(defaultPool!.dbConfig.name).toBe("primary");

        let pool = Base.connectionHandler.retrieveConnectionPool(connectionDescriptionName, {
          shard: 1,
        });
        expect(pool).not.toBeUndefined();
        expect(pool!.dbConfig.database).toBe("test/db/primary_shard_one.sqlite3");
        expect(pool!.dbConfig.name).toBe("primary_shard_one");

        pool = Base.connectionHandler.retrieveConnectionPool(connectionDescriptionName, {
          role: "reading",
          shard: 1,
        });
        expect(pool).not.toBeUndefined();
        expect(pool!.dbConfig.database).toBe("test/db/primary_shard_one_replica.sqlite3");
        expect(pool!.dbConfig.name).toBe("primary_shard_one_replica");

        await IntegerKeysBase.connectedTo({ shard: 1 }, async () => {
          expect(
            await (
              await IntegerKeysBase.leaseConnection()
            ).queryValue("SELECT file FROM pragma_database_list;"),
          ).toContain("primary_shard_one.sqlite3");
        });

        await IntegerKeysBase.connectedTo({ role: "reading", shard: 1 }, async () => {
          expect(
            await (
              await IntegerKeysBase.leaseConnection()
            ).queryValue("SELECT file FROM pragma_database_list;"),
          ).toContain("primary_shard_one_replica.sqlite3");
        });

        await expect(
          IntegerKeysBase.connectedTo({ shard: 2 }, async () => {
            await (
              await IntegerKeysBase.leaseConnection()
            ).queryValue("SELECT file FROM pragma_database_list;");
          }),
        ).rejects.toThrow(ConnectionNotDefined);
      } finally {
        Base.defaultShard = defaultShardWas;
        Base.configurations(prevConfigs);
        await Base.establishConnection(":arunit");
        setEnv("TRAILS_ENV", previousEnv);
      }
    },
  );

  it.skipIf(inMemoryDb())("switching connections via handler", async () => {
    const previousEnv = getEnv("TRAILS_ENV");
    setEnv("TRAILS_ENV", "default_env");

    const config = {
      default_env: {
        primary: { adapter: "sqlite3", database: "test/db/primary.sqlite3" },
        primary_replica: {
          adapter: "sqlite3",
          database: "test/db/primary.sqlite3",
          replica: true,
        },
        primary_shard_one: { adapter: "sqlite3", database: "test/db/primary_shard_one.sqlite3" },
        primary_shard_one_replica: {
          adapter: "sqlite3",
          database: "test/db/primary_shard_one.sqlite3",
          replica: true,
        },
      },
    };
    prevConfigs = Base.configurations();
    Base.configurations(config);
    try {
      await Base.connectsTo({
        shards: {
          default: { writing: ":primary", reading: ":primary_replica" },
          shard_one: { writing: ":primary_shard_one", reading: ":primary_shard_one_replica" },
        },
      });

      await Base.connectedTo({ role: "reading", shard: "default" }, async () => {
        expect(currentRole.call(Base as any)).toBe("reading");
        expect(Base.isConnectedTo({ role: "reading", shard: "default" })).toBeTruthy();
        expect(Base.isConnectedTo({ role: "writing", shard: "default" })).toBeFalsy();
        expect(Base.isConnectedTo({ role: "writing", shard: "shard_one" })).toBeFalsy();
        expect(Base.isConnectedTo({ role: "reading", shard: "shard_one" })).toBeFalsy();
        expect((await Base.leaseConnection()).isPreventingWrites()).toBeTruthy();
      });

      await Base.connectedTo({ role: "writing", shard: "default" }, async () => {
        expect(currentRole.call(Base as any)).toBe("writing");
        expect(Base.isConnectedTo({ role: "writing", shard: "default" })).toBeTruthy();
        expect(Base.isConnectedTo({ role: "reading", shard: "default" })).toBeFalsy();
        expect(Base.isConnectedTo({ role: "reading", shard: "shard_one" })).toBeFalsy();
        expect(Base.isConnectedTo({ role: "writing", shard: "shard_one" })).toBeFalsy();
        expect((await Base.leaseConnection()).isPreventingWrites()).toBeFalsy();
      });

      await Base.connectedTo({ role: "reading", shard: "shard_one" }, async () => {
        expect(currentRole.call(Base as any)).toBe("reading");
        expect(Base.isConnectedTo({ role: "reading", shard: "shard_one" })).toBeTruthy();
        expect(Base.isConnectedTo({ role: "writing", shard: "shard_one" })).toBeFalsy();
        expect(Base.isConnectedTo({ role: "writing", shard: "default" })).toBeFalsy();
        expect(Base.isConnectedTo({ role: "reading", shard: "default" })).toBeFalsy();
        expect((await Base.leaseConnection()).isPreventingWrites()).toBeTruthy();
      });

      await Base.connectedTo({ role: "writing", shard: "shard_one" }, async () => {
        expect(currentRole.call(Base as any)).toBe("writing");
        expect(Base.isConnectedTo({ role: "writing", shard: "shard_one" })).toBeTruthy();
        expect(Base.isConnectedTo({ role: "reading", shard: "shard_one" })).toBeFalsy();
        expect(Base.isConnectedTo({ role: "reading", shard: "default" })).toBeFalsy();
        expect(Base.isConnectedTo({ role: "writing", shard: "default" })).toBeFalsy();
        expect((await Base.leaseConnection()).isPreventingWrites()).toBeFalsy();
      });
    } finally {
      Base.configurations(prevConfigs);
      await Base.establishConnection(":arunit");
      setEnv("TRAILS_ENV", previousEnv);
    }
  });

  it.skipIf(inMemoryDb())("retrieves proper connection with nested connected to", async () => {
    const previousEnv = getEnv("TRAILS_ENV");
    setEnv("TRAILS_ENV", "default_env");

    const config = {
      default_env: {
        primary: { adapter: "sqlite3", database: "test/db/primary.sqlite3" },
        primary_replica: {
          adapter: "sqlite3",
          database: "test/db/primary.sqlite3",
          replica: true,
        },
        primary_shard_one: { adapter: "sqlite3", database: "test/db/primary_shard_one.sqlite3" },
        primary_shard_one_replica: {
          adapter: "sqlite3",
          database: "test/db/primary_shard_one.sqlite3",
          replica: true,
        },
      },
    };
    prevConfigs = Base.configurations();
    Base.configurations(config);
    try {
      await Base.connectsTo({
        shards: {
          default: { writing: ":primary", reading: ":primary_replica" },
          shard_one: { writing: ":primary_shard_one", reading: ":primary_shard_one_replica" },
        },
      });

      await Base.connectedTo({ role: "reading", shard: "shard_one" }, async () => {
        expect(Base.connectionPool().dbConfig.name).toBe("primary_shard_one_replica");

        await Base.connectedTo({ role: "writing" }, async () => {
          expect(Base.connectionPool().dbConfig.name).toBe("primary_shard_one");
        });

        await Base.connectedTo({ role: "reading", shard: "default" }, async () => {
          expect(Base.connectionPool().dbConfig.name).toBe("primary_replica");
        });

        expect(Base.connectionPool().dbConfig.name).toBe("primary_shard_one_replica");
      });
    } finally {
      Base.configurations(prevConfigs);
      await Base.establishConnection(":arunit");
      setEnv("TRAILS_ENV", previousEnv);
    }
  });

  it.skipIf(inMemoryDb())("connected to raises without a shard or role", async () => {
    let error: any;
    expect(() => {
      try {
        Base.connectedTo({}, () => {});
      } catch (e) {
        error = e;
        throw e;
      }
    }).toThrow(ArgumentError);
    expect(error.message).toEqual("must provide a `shard` and/or `role`.");
  });

  it.skipIf(inMemoryDb())("connects to raises with a shard and database key", async () => {
    let error: any;
    await expect(
      Base.connectsTo({
        database: { writing: ":arunit" },
        shards: { shard_one: { writing: ":arunit" } },
      } as any).catch((e) => {
        error = e;
        throw e;
      }),
    ).rejects.toThrow(ArgumentError);
    expect(error.message).toEqual(
      "`connects_to` can only accept a `database` or `shards` argument, but not both arguments.",
    );
  });

  it.skipIf(inMemoryDb())("retrieve connection pool with invalid shard", async () => {
    expect(Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base")).not.toBeUndefined();
    expect(
      Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base", { shard: "foo" }),
    ).toBeUndefined();
  });

  it.skipIf(inMemoryDb())("calling connected to on a non existent shard raises", async () => {
    await Base.connectsTo({ shards: { default: { writing: ":arunit", reading: ":arunit" } } });
    let error: any;
    await expect(
      Base.connectedTo({ role: "reading", shard: "foo" }, async () => {
        await Person.first();
      }).catch((e) => {
        error = e;
        throw e;
      }),
    ).rejects.toThrow(ConnectionNotDefined);
    expect(error.message).toEqual(
      "No database connection defined for 'foo' shard and 'reading' role.",
    );
    expect(error.connectionName).toEqual("ActiveRecord::Base");
    expect(error.shard).toEqual("foo");
    expect(error.role).toEqual("reading");
  });
  it.skipIf(inMemoryDb())(
    "calling connected to on a non existent role for shard raises",
    async () => {
      await Base.connectsTo({
        shards: {
          default: { writing: ":arunit", reading: ":arunit" },
          shard_one: { writing: ":arunit", reading: ":arunit" },
        },
      });
      let error: any;
      await expect(
        Base.connectedTo({ role: "non_existent", shard: "shard_one" }, async () => {
          await Person.first();
        }).catch((e) => {
          error = e;
          throw e;
        }),
      ).rejects.toThrow(ConnectionNotDefined);
      expect(error.message).toEqual(
        "No database connection defined for 'shard_one' shard and 'non_existent' role.",
      );
      expect(error.connectionName).toEqual("ActiveRecord::Base");
      expect(error.shard).toEqual("shard_one");
      expect(error.role).toEqual("non_existent");
    },
  );
  it.skipIf(inMemoryDb())(
    "calling connected to on a default role for non existent shard raises",
    async () => {
      await Base.connectsTo({ shards: { default: { writing: ":arunit", reading: ":arunit" } } });
      let error: any;
      await expect(
        Base.connectedTo({ shard: "foo" }, async () => {
          await Person.first();
        }).catch((e) => {
          error = e;
          throw e;
        }),
      ).rejects.toThrow(ConnectionNotDefined);
      expect(error.message).toEqual("No database connection defined for 'foo' shard.");
      expect(error.connectionName).toEqual("ActiveRecord::Base");
      expect(error.shard).toEqual("foo");
      expect(error.role).toEqual("writing");
    },
  );

  it.skipIf(inMemoryDb())("cannot swap shards while prohibited", async () => {
    const previousEnv = getEnv("TRAILS_ENV");
    setEnv("TRAILS_ENV", "default_env");

    const config = {
      default_env: {
        primary: { adapter: "sqlite3", database: "test/db/primary.sqlite3" },
        primary_shard_one: { adapter: "sqlite3", database: "test/db/primary_shard_one.sqlite3" },
      },
    };
    prevConfigs = Base.configurations();
    Base.configurations(config);
    try {
      await Base.connectsTo({
        shards: {
          default: { writing: ":primary" },
          shard_one: { writing: ":primary_shard_one" },
        },
      });

      expect(() => {
        Base.prohibitShardSwapping(() => {
          Base.connectedTo({ role: "reading", shard: "default" }, () => {});
        });
      }).toThrow(/cannot swap `shard` while shard swapping is prohibited/);
    } finally {
      Base.configurations(prevConfigs);
      await Base.establishConnection(":arunit");
      setEnv("TRAILS_ENV", previousEnv);
    }
  });

  it.skipIf(inMemoryDb())("can swap roles while shard swapping is prohibited", async () => {
    const previousEnv = getEnv("TRAILS_ENV");
    setEnv("TRAILS_ENV", "default_env");

    const config = {
      default_env: {
        primary: { adapter: "sqlite3", database: "test/db/primary.sqlite3" },
        primary_replica: {
          adapter: "sqlite3",
          database: "test/db/primary.sqlite3",
          replica: true,
        },
      },
    };
    prevConfigs = Base.configurations();
    Base.configurations(config);
    try {
      await Base.connectsTo({
        shards: { default: { writing: ":primary", reading: ":primary_replica" } },
      });

      expect(() => {
        Base.prohibitShardSwapping(() => {
          Base.connectedTo({ role: "reading" }, () => {});
        });
      }).not.toThrow();
    } finally {
      Base.configurations(prevConfigs);
      await Base.establishConnection(":arunit");
      setEnv("TRAILS_ENV", previousEnv);
    }
  });

  it("default shard is chosen by first key or default", async () => {
    class SecondaryBase extends Base {
      static override abstractClass = true;
    }
    class SomeOtherBase extends Base {
      static override abstractClass = true;
    }
    await SecondaryBase.connectsTo({
      shards: { not_default: { writing: { database: ":memory:", adapter: "sqlite3" } } },
    });
    await SomeOtherBase.connectsTo({
      database: { writing: { database: ":memory:", adapter: "sqlite3" } },
    });
    expect(SecondaryBase.defaultShard).toBe("not_default");
    expect(SomeOtherBase.defaultShard).toBe("default");
  });

  it("same shards across clusters", async () => {
    class SecondaryBase extends Base {
      static {
        this.abstractClass = true;
      }
    }
    class ShardConnectionTestModel extends SecondaryBase {
      declare shard_key: string;
    }

    class SomeOtherBase extends Base {
      static {
        this.abstractClass = true;
      }
    }
    class ShardConnectionTestModelB extends SomeOtherBase {
      declare shard_key: string;
    }

    await SecondaryBase.connectsTo({
      shards: { one: { writing: { database: ":memory:", adapter: "sqlite3" } } },
    });
    await SomeOtherBase.connectsTo({
      shards: { one: { writing: { database: ":memory:", adapter: "sqlite3" } } },
    });

    await Base.connectedTo({ role: "writing", shard: "one" }, async () => {
      await (
        await ShardConnectionTestModel.leaseConnection()
      ).execute(`CREATE TABLE "shard_connection_test_models" (shard_key VARCHAR (255))`);
      await ShardConnectionTestModel.loadSchema();
      await ShardConnectionTestModel.createBang({ shard_key: "test_model_default" });

      await (
        await ShardConnectionTestModelB.leaseConnection()
      ).execute(`CREATE TABLE "shard_connection_test_model_bs" (shard_key VARCHAR (255))`);
      await ShardConnectionTestModelB.loadSchema();
      await ShardConnectionTestModelB.createBang({ shard_key: "test_model_b_default" });

      expect(
        (await ShardConnectionTestModel.where({ shard_key: "test_model_default" }).take())
          ?.shard_key,
      ).toEqual("test_model_default");
      expect(
        (await ShardConnectionTestModelB.where({ shard_key: "test_model_b_default" }).take())
          ?.shard_key,
      ).toEqual("test_model_b_default");
    });
  });

  it("sharding separation", async () => {
    class SecondaryBase extends Base {
      static {
        this.abstractClass = true;
      }
    }
    class ShardConnectionTestModel extends SecondaryBase {
      declare shard_key: string;
    }

    await SecondaryBase.connectsTo({
      shards: {
        default: { writing: { database: ":memory:", adapter: "sqlite3" } },
        one: { writing: { database: ":memory:", adapter: "sqlite3" } },
      },
    });

    for (const shardName of ["default", "one"]) {
      await Base.connectedTo({ role: "writing", shard: shardName }, async () => {
        await (
          await ShardConnectionTestModel.leaseConnection()
        ).execute(`CREATE TABLE "shard_connection_test_models" (shard_key VARCHAR (255))`);
      });
    }

    await ShardConnectionTestModel.loadSchema();
    await ShardConnectionTestModel.createBang({ shard_key: "foo" });

    await Base.connectedTo({ role: "writing", shard: "default" }, async () => {
      expect(await (ShardConnectionTestModel as any).findByShardKey("foo")).toBeTruthy();
    });

    await Base.connectedTo({ role: "writing", shard: "one" }, async () => {
      expect(await (ShardConnectionTestModel as any).findByShardKey("foo")).toBeFalsy();
      await ShardConnectionTestModel.createBang({ shard_key: "bar" });
    });

    expect(await (ShardConnectionTestModel as any).findByShardKey("bar")).toBeFalsy();
    expect(await (ShardConnectionTestModel as any).findByShardKey("foo")).toBeTruthy();
  });
});
