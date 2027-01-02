import "../../lib/destroy-association-async-job.js";
import { connect } from "./connection.js";
import { isBootLaidTablesRecorded } from "./drop-all-tables.js";
import { getEnv } from "@blazetrails/activesupport";
import { getOs } from "@blazetrails/ruby-compat/os-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Base } from "../../lib/base.js";
import { ConnectionNotEstablished } from "../../lib/errors.js";
import { DatabaseTasks } from "../../lib/tasks/database-tasks.js";
import { SQLiteDatabaseTasks } from "../../lib/tasks/sqlite-database-tasks.js";

const dyBoot = globalThis as typeof globalThis & {
  __arDyBootDbConfig?: unknown;
  __arDyPreviousFile?: string;
  __vitest_worker__?: { filepath?: string };
};
if (dyBoot.__arDyBootDbConfig !== undefined && isBootLaidTablesRecorded()) {
  const { resetTestTables } = await import("./drop-all-tables.js");
  let established = true;
  try {
    await Base.leaseConnection();
  } catch (error) {
    if (!(error instanceof ConnectionNotEstablished)) throw error;
    established = false;
  }
  if (!established || Base.connectionDbConfig() !== dyBoot.__arDyBootDbConfig) {
    await connect();
    dyBoot.__arDyBootDbConfig = Base.connectionDbConfig();
  }
  const leaks: string[] = [];
  for (const pool of Base.connectionHandler.connectionPoolList("all")) {
    const leaked = pool.isActiveConnection();
    if (!leaked?.isTransactionOpen()) continue;
    leaks.push(`${leaked.openTransactions()} open transaction(s) on ${pool.dbConfig.name}`);
    while (leaked.isTransactionOpen()) await leaked.rollbackTransaction();
  }
  if (leaks.length > 0) {
    throw new RuntimeError(
      `${dyBoot.__arDyPreviousFile ?? "unknown file"} left ${leaks.join(", ")}`,
    );
  }
  const { adapterSpecificTables, stampCanonicalSchema } =
    await import("./canonical-schema-stamp.js");
  const { loadAdapterSpecificSchema } = await import("./load-schema-helper.js");
  const reentryConn = await Base.leaseConnection();
  const laid = await adapterSpecificTables(reentryConn);
  await resetTestTables(reentryConn);
  const present = new Set(await reentryConn.tables());
  const intact = laid !== null && laid.every((name) => present.has(name));
  if (!intact) await loadAdapterSpecificSchema(reentryConn);
  await stampCanonicalSchema(reentryConn, undefined, intact ? laid : undefined);
  await Base.connectionPool().schemaMigration.createTable();
  const { FixtureSet } = await import("../../lib/fixtures.js");
  FixtureSet.resetCache();
  const { rootTestCase } = await import("./use-fixtures.js");
  rootTestCase().prototype.invalidateAlreadyLoadedFixtures();
} else {
  const { adapter, envConfig } = await connect();

  const pgExclusive = adapter === "postgres" && !!getEnv("AR_PG_EXCLUSIVE_DB");
  const mysqlExclusive = adapter === "mysql" && !!getEnv("AR_MYSQL_EXCLUSIVE_DB");
  const ownsDatabase =
    (adapter === "sqlite" && envConfig.database !== ":memory:") || pgExclusive || mysqlExclusive;

  const { recordBootLaidTables, dropAllTables, purgeToCanonicalTables } =
    await import("./drop-all-tables.js");
  const { loadSchema, loadAdapterSpecificSchema } = await import("./load-schema-helper.js");
  const { canonicalSchemaUpToDate, stampCanonicalSchema, adapterSpecificTables } =
    await import("./canonical-schema-stamp.js");
  const { recordBootOutcome } = await import("./boot-outcome.js");

  if (await canonicalSchemaUpToDate(await Base.leaseConnection())) {
    const conn = await Base.leaseConnection();
    const laid = await adapterSpecificTables(conn);
    await purgeToCanonicalTables(conn, laid ?? []);
    const present = new Set(await conn.tables());
    const intact = laid !== null && laid.every((name) => present.has(name));
    if (!intact) await loadAdapterSpecificSchema(conn);
    await stampCanonicalSchema(conn, undefined, intact ? laid : undefined);
    await recordBootOutcome("fastPath", await canonicalSchemaUpToDate(conn));
  } else {
    if (adapter === "sqlite" && ownsDatabase) {
      await new SQLiteDatabaseTasks(envConfig, getOs().cwd()).purge();
    } else if (ownsDatabase) {
      await DatabaseTasks.purge(envConfig);
    } else {
      await dropAllTables(await Base.leaseConnection());
    }
    const canonicalConn = await Base.leaseConnection();
    await loadSchema(canonicalConn);
    await stampCanonicalSchema(canonicalConn);
    await recordBootOutcome("fullLoad", await canonicalSchemaUpToDate(canonicalConn));
  }

  await Base.connectionPool().schemaMigration.createTable();

  const _conn = (await Base.leaseConnection()) as unknown as {
    tableExists(n: string): Promise<boolean>;
  };
  const missingTables: string[] = [];
  for (const t of ["accounts", "topics", "posts", "defaults"]) {
    if (!(await _conn.tableExists(t))) missingTables.push(t);
  }
  if (missingTables.length > 0) {
    throw new RuntimeError(
      `[test-setup-dy] schema load incomplete — missing tables: ${missingTables.join(", ")}`,
    );
  }

  const { provisionSecondDatabase } = await import("./setup-second-pool.js");
  await provisionSecondDatabase();

  const { captureWritingPoolBaseline } = await import("../cases/helper.js");
  captureWritingPoolBaseline();

  const bootConn = await Base.leaseConnection();
  const bootDbConfig = Base.connectionDbConfig();
  await recordBootLaidTables(bootConn);
  dyBoot.__arDyBootDbConfig = bootDbConfig;
}
dyBoot.__arDyPreviousFile = dyBoot.__vitest_worker__?.filepath;
