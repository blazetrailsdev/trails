import { afterEach, describe, expect, it } from "vitest";
import {
  execute,
  type MigrationClass,
  migrate,
  assertSafe,
  withOption,
  withLockedTable,
  StrongMigrations,
  assertRaises,
  isPostgresql,
  isMysql,
  isMariadb,
  isTransactionTimeout,
  isSqlite,
} from "./test-helper.js";
import { LockWaitTimeout, StatementInvalid } from "@blazetrails/activerecord";
import { hours, seconds } from "@blazetrails/activesupport";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { PG } from "@blazetrails/pg";
import { AddIndexConcurrently } from "./migrations/add-index.js";
import {
  CheckTimeouts,
  CheckTransactionTimeoutWithoutStatement,
  globals,
  CheckLockTimeout,
  CheckLockTimeoutRetries,
  CheckLockTimeoutRetriesCommitDbTransaction,
  CheckLockTimeoutRetriesNoDdlTransaction,
  CheckLockTimeoutRetriesTransaction,
  CheckLockTimeoutRetriesTransactionDdlTransaction,
} from "./migrations/timeouts.js";

describe.skipIf(isSqlite())("TimeoutsTest", () => {
  afterEach(async () => {
    await resetTimeouts();
  });

  it.skipIf(!isPostgresql() && !isMysql() && !isMariadb())("timeouts", async () => {
    StrongMigrations.statementTimeout = hours(1);
    StrongMigrations.transactionTimeout = hours(2);
    StrongMigrations.lockTimeout = seconds(10);

    await migrate(CheckTimeouts);

    if (isPostgresql()) {
      expect(globals.statementTimeout).toBe("1h");
      if (isTransactionTimeout()) expect(globals.transactionTimeout).toBe("2h");
      expect(globals.lockTimeout).toBe("10s");
    } else {
      expect(globals.statementTimeout).toBe(3600);
      expect(globals.lockTimeout).toBe(10);
    }
  });

  it.skipIf(!isPostgresql() && !isMysql() && !isMariadb())("statement timeout float", async () => {
    StrongMigrations.statementTimeout = seconds(0.5);

    await migrate(CheckTimeouts);

    if (isPostgresql()) {
      expect(globals.statementTimeout).toBe("500ms");
    } else {
      expect(globals.statementTimeout).toBe(0.5);
    }
  });

  it.skipIf(!isPostgresql() && !isMysql())("statement timeout float ceil", async () => {
    StrongMigrations.statementTimeout = seconds(1.000001);

    await migrate(CheckTimeouts);

    if (isPostgresql()) {
      expect(globals.statementTimeout).toBe("1001ms");
    } else {
      expect(globals.statementTimeout).toBe(1.001);
    }
  });

  it.skipIf(!isTransactionTimeout())("transaction timeout float", async () => {
    StrongMigrations.transactionTimeout = seconds(0.5);

    await migrate(CheckTimeouts);

    expect(globals.transactionTimeout).toBe("500ms");
  });

  it.skipIf(!isTransactionTimeout())("transaction timeout float ceil", async () => {
    StrongMigrations.transactionTimeout = seconds(1.000001);

    await migrate(CheckTimeouts);

    expect(globals.transactionTimeout).toBe("1001ms");
  });

  it.skipIf(!isTransactionTimeout())("transaction timeout is set before statements", async () => {
    StrongMigrations.transactionTimeout = seconds(1);

    await migrate(CheckTransactionTimeoutWithoutStatement);

    expect(globals.transactionTimeout).toBe("1s");
  });

  it.skipIf(!isPostgresql())("lock timeout float", async () => {
    StrongMigrations.lockTimeout = seconds(0.5);

    await migrate(CheckTimeouts);

    expect(globals.lockTimeout).toBe("500ms");
  });

  it.skipIf(!isPostgresql())("timeouts string", async () => {
    StrongMigrations.statementTimeout = "1h";
    StrongMigrations.transactionTimeout = "2h";
    StrongMigrations.lockTimeout = "1d";

    await migrate(CheckTimeouts);

    expect(globals.statementTimeout).toBe("1h");
    if (isTransactionTimeout()) expect(globals.transactionTimeout).toBe("2h");
    expect(globals.lockTimeout).toBe("1d");
  });

  it("lock timeout limit", async () => {
    try {
      StrongMigrations.lockTimeoutLimit = seconds(10);
      StrongMigrations.lockTimeout = seconds(20);

      await expect(() => migrate(CheckLockTimeout)).toOutput(
        /Lock timeout is longer than 10 seconds/,
        "stderr",
      );
    } finally {
      StrongMigrations.lockTimeoutLimit = null;
    }
  });

  it.skipIf(!isPostgresql())("lock timeout limit postgresql", async () => {
    try {
      StrongMigrations.lockTimeoutLimit = seconds(10);

      await execute("SET lock_timeout = '100ms'");
      const stderr = await capture("stderr", () => migrate(CheckLockTimeout));
      expect(stderr).not.toMatch(/Lock timeout is longer than 10 seconds/);

      for (const timeout of ["1min", "1h", "1d"]) {
        await execute(`SET lock_timeout = '${timeout}'`);
        await expect(() => migrate(CheckLockTimeout)).toOutput(
          /Lock timeout is longer than 10 seconds/,
          "stderr",
        );
      }
    } finally {
      StrongMigrations.lockTimeoutLimit = null;
    }
  });

  it("lock timeout retries", async () => {
    await assertRetries(CheckLockTimeoutRetries);

    expect(globals.migrateAttempts).toBe(isPostgresql() ? 3 : 1);
  });

  it("lock timeout retries no retries", async () => {
    await withLockTimeoutRetries({ lock: false }, async () => {
      await assertSafe(CheckLockTimeoutRetries);
      expect(globals.migrateAttempts).toBe(2);
    });
  });

  it("lock timeout retries transaction", async () => {
    await refuteRetries(CheckLockTimeoutRetriesTransaction);

    expect(globals.migrateAttempts).toBe(1);
    expect(globals.transactionAttempts).toBe(1);
  });

  it.skipIf(!isPostgresql())("lock timeout retries transaction ddl transaction", async () => {
    await assertRetries(CheckLockTimeoutRetriesTransactionDdlTransaction);

    expect(globals.migrateAttempts).toBe(3);
    expect(globals.transactionAttempts).toBe(3);
  });

  it("lock timeout retries no ddl transaction", async () => {
    await assertRetries(CheckLockTimeoutRetriesNoDdlTransaction);

    expect(globals.migrateAttempts).toBe(1);
  });

  it.skipIf(!isPostgresql())("lock timeout retries commit db transaction", async () => {
    await refuteRetries(CheckLockTimeoutRetriesCommitDbTransaction);

    expect(globals.migrateAttempts).toBe(1);
  });

  it.skipIf(!isPostgresql())("lock timeout retries add index", async () => {
    const error = await assertRaises(StatementInvalid, async () => {
      await withLockTimeoutRetries({}, async () => {
        await migrate(AddIndexConcurrently);
      });
    });
    expect(error.cause).toBeInstanceOf(PG.DuplicateTable);

    await migrate(AddIndexConcurrently, { direction: "down" });
  });

  it.skipIf(!isPostgresql())("lock timeout retries add index remove invalid indexes", async () => {
    await withOption("removeInvalidIndexes", true, async () => {
      await assertRetries(AddIndexConcurrently);
    });

    await migrate(AddIndexConcurrently, { direction: "down" });
  });

  async function resetTimeouts(): Promise<void> {
    StrongMigrations.lockTimeout = null;
    StrongMigrations.transactionTimeout = null;
    StrongMigrations.statementTimeout = null;
    if (isPostgresql()) {
      await execute("RESET lock_timeout");
      if (isTransactionTimeout()) await execute("RESET transaction_timeout");
      await execute("RESET statement_timeout");
    } else if (isMysql()) {
      await execute("SET max_execution_time = DEFAULT");
      await execute("SET lock_wait_timeout = DEFAULT");
    } else if (isMariadb()) {
      await execute("SET max_statement_time = DEFAULT");
      await execute("SET lock_wait_timeout = DEFAULT");
    }
  }

  async function withLockTimeoutRetries(
    { lock = true }: { lock?: boolean },
    block: () => Promise<void>,
  ): Promise<void> {
    try {
      StrongMigrations.lockTimeout = isPostgresql() ? 0.1 : 1;
      StrongMigrations.lockTimeoutRetries = 2;
      StrongMigrations.lockTimeoutRetryDelay = 0;
      globals.migrateAttempts = 0;
      globals.transactionAttempts = 0;

      if (lock) {
        await withLockedTable("users", block);
      } else {
        await block();
      }
    } finally {
      StrongMigrations.lockTimeoutRetries = 0;
      StrongMigrations.lockTimeoutRetryDelay = 5;
    }
  }

  async function assertRetries(
    klass: MigrationClass,
    { retries = 2, ...options }: { retries?: number; lock?: boolean } = {},
  ): Promise<void> {
    let retryCount = 0;

    await assertRaises(LockWaitTimeout, async () => {
      await withLockTimeoutRetries(options, async () => {
        const migration = new klass();
        const originalSay = migration.say.bind(migration);
        migration.say = (message, ...args) => {
          originalSay(message, ...args);
          if (message.includes("Lock timeout")) retryCount += 1;
        };
        await migrate(migration);
      });
    });
    expect(retryCount).toBe(retries);
  }

  async function refuteRetries(
    migration: MigrationClass,
    options: { lock?: boolean } = {},
  ): Promise<void> {
    await assertRetries(migration, { retries: 0, ...options });
  }
});
