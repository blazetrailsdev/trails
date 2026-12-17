import { describe, it, expect, beforeEach } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File as RubyFile } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { include, constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Notifications, onLoad } from "@blazetrails/activesupport";
import { Minitest } from "@blazetrails/activesupport/testing/assertions";
import { Base } from "../../lib/base.js";
import "../../lib/relation.js";
import { TestFixtures } from "../../lib/test-fixtures.js";
import { fixtures } from "../support/use-fixtures.js";
import { ConnectionHandler } from "../../lib/connection-adapters/abstract/connection-handler.js";
import { PoolConfig } from "../../lib/connection-adapters/pool-config.js";
import { inMemoryDb } from "../support/adapter-helper.js";
import { Zine } from "../models/zine.js";

constSet(TopLevel, "Zine", Zine);

describe("TestFixturesTest", () => {
  const { self } = fixtures([], { useTransactionalTests: false });

  let klass: new () => object;

  beforeEach(() => {
    klass = class {};
    include(klass, TestFixtures);
  });

  it("use transactional tests defaults to true", () => {
    expect(true).toEqual((klass as { useTransactionalTests?: unknown }).useTransactionalTests);
  });

  it("use transactional tests can be overridden", () => {
    (klass as { useTransactionalTests?: unknown }).useTransactionalTests = "foobar";

    expect("foobar").toEqual((klass as { useTransactionalTests?: unknown }).useTransactionalTests);
  });

  it("inclusion runs active record fixtures load hook", () => {
    onLoad("active_record_fixtures", function (base: { fixturePaths: string[] }) {
      base.fixturePaths.push("test/fixtures");
    });
    const klass = class {};

    include(klass, TestFixtures);

    expect((klass as unknown as { fixturePaths: string[] }).fixturePaths).toContain(
      "test/fixtures",
    );
  });

  it.skipIf(inMemoryDb())("doesnt rely on active support test case specific methods", async () => {
    const tmpDir = Dir.mktmpdir();
    let oldHandler: ConnectionHandler | undefined;
    try {
      RubyFile.write(RubyFile.join(tmpDir, "zines.yml"), "going_out:\n  title: Hello\n");

      const klass = class extends Minitest.Test {
        declare static fixturePaths: string[];
        declare static useTransactionalTests: boolean;
        declare static fixtures: (...fixtureSetNames: unknown[]) => void;
        declare zines: (name: string) => Promise<Zine>;

        static {
          include(this, TestFixtures);

          this.fixturePaths = [tmpDir];
          this.useTransactionalTests = true;

          this.fixtures(":all");
        }

        async testRunSuccessfully() {
          expect(((await Zine.first()) as Zine).title).toBe("Hello");
          expect((await this.zines("going_out")).title).toBe("Hello");
        }
      };

      Notifications.unsubscribe(self()._connectionSubscriber);
      self()._connectionSubscriber = null;

      oldHandler = Base.connectionHandler;
      Base.connectionHandler = new ConnectionHandler();
      await Base.establishConnection(":arunit");

      const testResult = await new klass("testRunSuccessfully").run();
      expect(testResult.isPassed()).toBeTruthy();
    } finally {
      Base.connectionHandler = oldHandler!;
      await self().cleanUpConnectionHandler();
      FileUtils.rmR(tmpDir);
    }
  });
  it.skipIf(inMemoryDb())(
    "teardown shared connection pool disconnects pool configs for removed roles",
    async () => {
      const handler = Base.connectionHandler;
      try {
        const dbConfig = Base.configurations().configsFor({ envName: "arunit", name: "primary" })!;
        const poolManager = handler["_connectionNameToPoolManager"].get("ActiveRecord::Base")!;
        const writingPoolConfig = poolManager.getPoolConfig("writing", "default")!;
        const readingPoolConfig = new PoolConfig(Base, dbConfig, "reading", "default");
        poolManager.setPoolConfig("reading", "default", readingPoolConfig);

        const readingPool = readingPoolConfig.pool;
        const connection = await readingPool.checkout();
        await connection.execute("SELECT 1");
        readingPool.checkin(connection);

        self().setupSharedConnectionPool();
        expect(poolManager.getPoolConfig("reading", "default")).toBe(writingPoolConfig);

        await self().cleanUpConnectionHandler();
        await self().teardownSharedConnectionPool();

        expect(writingPoolConfig.pool.automaticReconnect).toBeTruthy();
        expect(readingPool.isConnected()).toBeFalsy();
      } finally {
        if (self()._savedPoolConfigs != null && self()._savedPoolConfigs.size > 0)
          await self().teardownSharedConnectionPool();
        await self().cleanUpConnectionHandler();
      }
    },
  );

  it.skipIf(inMemoryDb())("transactional tests per db explicitly disabled", async () => {
    const tmpDir = Dir.mktmpdir();
    try {
      RubyFile.write(RubyFile.join(tmpDir, "zines.yml"), "going_out:\n  title: Hello\n");

      const klass = class extends Minitest.Test {
        declare static fixturePaths: string[];
        declare static useTransactionalTests: boolean;
        declare static fixtures: (...fixtureSetNames: unknown[]) => void;
        declare static skipTransactionalTestsForDatabase: (databaseName: string) => void;
        declare static useTransactionalTestsForDatabase: (databaseName: string) => void;
        declare zines: (name: string) => Promise<Zine>;

        static {
          include(this, TestFixtures);

          this.fixturePaths = [tmpDir];
          this.useTransactionalTests = true;
          this.skipTransactionalTestsForDatabase("primary");

          this.fixtures(":all");
        }

        async testRunSuccessfully() {
          expect(((await Zine.first()) as Zine).title).toBe("Hello");
          expect((await this.zines("going_out")).title).toBe("Hello");
          await ((await Zine.first()) as Zine).updateBang({ title: "Goodbye" });
        }
      };

      const testResult = await new klass("testRunSuccessfully").run();
      expect(testResult.isPassed()).toBeTruthy();
      expect(((await Zine.first()) as Zine).title).toBe("Goodbye");
    } finally {
      FileUtils.rmR(tmpDir);
    }
  });

  it.skipIf(inMemoryDb())("transactional tests per db explicitly enabled", async () => {
    const tmpDir = Dir.mktmpdir();
    try {
      RubyFile.write(RubyFile.join(tmpDir, "zines.yml"), "going_out:\n  title: Hello\n");

      const klass = class extends Minitest.Test {
        declare static fixturePaths: string[];
        declare static useTransactionalTests: boolean;
        declare static fixtures: (...fixtureSetNames: unknown[]) => void;
        declare static skipTransactionalTestsForDatabase: (databaseName: string) => void;
        declare static useTransactionalTestsForDatabase: (databaseName: string) => void;
        declare zines: (name: string) => Promise<Zine>;

        static {
          include(this, TestFixtures);

          this.fixturePaths = [tmpDir];
          this.useTransactionalTests = false;
          this.useTransactionalTestsForDatabase("primary");

          this.fixtures(":all");
        }

        async testRunSuccessfully() {
          expect(((await Zine.first()) as Zine).title).toBe("Hello");
          expect((await this.zines("going_out")).title).toBe("Hello");
          await ((await Zine.first()) as Zine).updateBang({ title: "Goodbye" });
        }
      };

      const testResult = await new klass("testRunSuccessfully").run();
      expect(testResult.isPassed()).toBeTruthy();
      expect(((await Zine.first()) as Zine).title).toBe("Hello");
    } finally {
      FileUtils.rmR(tmpDir);
    }
  });

  it.skipIf(inMemoryDb())("transactional tests per db default enabled", async () => {
    const tmpDir = Dir.mktmpdir();
    try {
      RubyFile.write(RubyFile.join(tmpDir, "zines.yml"), "going_out:\n  title: Hello\n");

      const klass = class extends Minitest.Test {
        declare static fixturePaths: string[];
        declare static useTransactionalTests: boolean;
        declare static fixtures: (...fixtureSetNames: unknown[]) => void;
        declare static skipTransactionalTestsForDatabase: (databaseName: string) => void;
        declare static useTransactionalTestsForDatabase: (databaseName: string) => void;
        declare zines: (name: string) => Promise<Zine>;

        static {
          include(this, TestFixtures);

          this.fixturePaths = [tmpDir];
          this.useTransactionalTests = true;
          this.skipTransactionalTestsForDatabase("unrelated");

          this.fixtures(":all");
        }

        async testRunSuccessfully() {
          expect(((await Zine.first()) as Zine).title).toBe("Hello");
          expect((await this.zines("going_out")).title).toBe("Hello");
          await ((await Zine.first()) as Zine).updateBang({ title: "Goodbye" });
        }
      };

      const testResult = await new klass("testRunSuccessfully").run();
      expect(testResult.isPassed()).toBeTruthy();
      expect(((await Zine.first()) as Zine).title).toBe("Hello");
    } finally {
      FileUtils.rmR(tmpDir);
    }
  });

  it.skipIf(inMemoryDb())("transactional tests per db default disabled", async () => {
    const tmpDir = Dir.mktmpdir();
    try {
      RubyFile.write(RubyFile.join(tmpDir, "zines.yml"), "going_out:\n  title: Hello\n");

      const klass = class extends Minitest.Test {
        declare static fixturePaths: string[];
        declare static useTransactionalTests: boolean;
        declare static fixtures: (...fixtureSetNames: unknown[]) => void;
        declare static skipTransactionalTestsForDatabase: (databaseName: string) => void;
        declare static useTransactionalTestsForDatabase: (databaseName: string) => void;
        declare zines: (name: string) => Promise<Zine>;

        static {
          include(this, TestFixtures);

          this.fixturePaths = [tmpDir];
          this.useTransactionalTests = false;
          this.useTransactionalTestsForDatabase("unrelated");

          this.fixtures(":all");
        }

        async testRunSuccessfully() {
          expect(((await Zine.first()) as Zine).title).toBe("Hello");
          expect((await this.zines("going_out")).title).toBe("Hello");
          await ((await Zine.first()) as Zine).updateBang({ title: "Goodbye" });
        }
      };

      const testResult = await new klass("testRunSuccessfully").run();
      expect(testResult.isPassed()).toBeTruthy();
      expect(((await Zine.first()) as Zine).title).toBe("Goodbye");
    } finally {
      FileUtils.rmR(tmpDir);
    }
  });
});
