import { TestMigration } from "../support/active-record.js";
import { isMysql, isPostgresql, isTransactionTimeout } from "../support/helpers.js";

export const globals: {
  statementTimeout?: unknown;
  transactionTimeout?: unknown;
  lockTimeout?: unknown;
  migrateAttempts: number;
  transactionAttempts: number;
} = { migrateAttempts: 0, transactionAttempts: 0 };

async function show(migration: InstanceType<typeof TestMigration>, sql: string, column: string) {
  const connection = await migration.connection;
  return (await connection.selectAll(sql)).first()![column];
}

export class CheckTimeouts extends TestMigration {
  async change(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.execute("SELECT 1");
    });

    if (isPostgresql()) {
      globals.statementTimeout = await show(this, "SHOW statement_timeout", "statement_timeout");
    } else if (isMysql()) {
      globals.statementTimeout =
        Number(await show(this, "SHOW VARIABLES LIKE 'max_execution_time'", "Value")) / 1000;
    } else {
      globals.statementTimeout = Number(
        await show(this, "SHOW VARIABLES LIKE 'max_statement_time'", "Value"),
      );
    }

    globals.transactionTimeout =
      isPostgresql() && isTransactionTimeout()
        ? await show(this, "SHOW transaction_timeout", "transaction_timeout")
        : null;

    if (isPostgresql()) {
      globals.lockTimeout = await show(this, "SHOW lock_timeout", "lock_timeout");
    } else {
      globals.lockTimeout = Number(
        await show(this, "SHOW VARIABLES LIKE 'lock_wait_timeout'", "Value"),
      );
    }
  }
}

export class CheckTransactionTimeoutWithoutStatement extends TestMigration {
  async change(): Promise<void> {
    globals.transactionTimeout =
      isPostgresql() && isTransactionTimeout()
        ? await show(this, "SHOW transaction_timeout", "transaction_timeout")
        : null;
  }
}

export class CheckLockTimeout extends TestMigration {
  async change(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.execute("SELECT 1");
    });
  }
}

export class CheckLockTimeoutRetries extends TestMigration {
  async change(): Promise<void> {
    globals.migrateAttempts += 1;
    await this.addColumn("users", "nice", "boolean");
  }
}

export class CheckLockTimeoutRetriesTransaction extends TestMigration {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    globals.migrateAttempts += 1;

    await this.transaction(async () => {
      globals.transactionAttempts += 1;
      await this.addColumn("users", "nice", "boolean");
    });
  }
}

export class CheckLockTimeoutRetriesTransactionDdlTransaction extends TestMigration {
  async change(): Promise<void> {
    globals.migrateAttempts += 1;

    await this.transaction(async () => {
      globals.transactionAttempts += 1;
      await this.addColumn("users", "nice", "boolean");
    });
  }
}

export class CheckLockTimeoutRetriesNoDdlTransaction extends TestMigration {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    globals.migrateAttempts += 1;
    await this.addColumn("users", "nice", "boolean");
  }
}

export class CheckLockTimeoutRetriesCommitDbTransaction extends TestMigration {
  async change(): Promise<void> {
    globals.migrateAttempts += 1;
    await this.commitDbTransaction();

    await this.beginDbTransaction();
    await this.addColumn("users", "nice", "boolean");
  }
}
