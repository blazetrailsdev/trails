import type {
  Migration,
  MigrationProxy,
  Migrator as ActiveRecordMigrator,
} from "@blazetrails/activerecord/migration.js";
import { Migration as ActiveRecordMigration } from "@blazetrails/activerecord";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { StrongMigrations } from "./namespaces.js";

export async function ddlTransaction(
  this: ActiveRecordMigrator,
  migration: MigrationProxy | Migration,
  ...args: unknown[]
): Promise<unknown> {
  const retries =
    StrongMigrations.lockTimeoutRetries > 0 &&
    (await this.isUseTransaction(migration as MigrationProxy));
  if (!(retries || StrongMigrations.transactionTimeout != null)) {
    return await rbCallSuper(this, ddlTransaction, migration, ...args);
  }

  if (!(migration instanceof ActiveRecordMigration) && rbObjRespondTo(migration, "migration")) {
    migration = await migration.migration();
  }

  const checker = (migration as Migration).strongMigrationsChecker();
  if (await checker.isSkip()) return await rbCallSuper(this, ddlTransaction, migration, ...args);

  await checker.setTransactionTimeout();
  if (!retries) return await rbCallSuper(this, ddlTransaction, migration, ...args);

  return await checker.retryLockTimeouts({ checkCommitted: true }, async () => {
    checker.reset();

    return await rbCallSuper(this, ddlTransaction, migration, ...args);
  });
}

export const Migrator = { ddlTransaction };
