import "../constants.sqlite-database-tasks.generated.js";
import { getChildProcessAsync } from "@blazetrails/ruby-compat/child-process-adapter";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { rbEqq } from "@blazetrails/ruby-compat/rb-equal";
import { kernelArray } from "@blazetrails/activesupport";
import type { AbstractAdapter as DatabaseAdapter } from "../connection-adapters/abstract-adapter.js";
import type { SQLite3Adapter } from "../connection-adapters/sqlite3-adapter.js";
import type { DatabaseConfig } from "../database-configurations/database-config.js";
import { Base } from "../base.js";
import { DatabaseTasks } from "./database-tasks.js";
import { AbstractTasks } from "./abstract-tasks.js";
import type { HashConfig } from "../database-configurations/hash-config.js";
import type { Base as BaseClass } from "../base.js";
import { StatementInvalid } from "../errors.js";
import { Tasks } from "../namespaces.js";
import { NoDatabaseError, DatabaseAlreadyExists } from "../errors.js";

export class SQLiteDatabaseTasks extends AbstractTasks {
  /** @internal */
  private readonly root: string | null;

  constructor(dbConfig: DatabaseConfig, root: string | null = DatabaseTasks.root) {
    super(dbConfig);
    this.root = root;
  }

  async create(): Promise<DatabaseAdapter> {
    if (File.isExist(this.dbConfig.database as string)) throw new DatabaseAlreadyExists();

    await this.establishConnection();
    return await this.connection();
  }

  async drop(): Promise<void> {
    try {
      const dbPath = this.dbConfig.database as string;
      const file = File.isAbsolutePath(dbPath) ? dbPath : File.join(this.root!, dbPath);
      FileUtils.rm(file);
      FileUtils.rmF([`${file}-shm`, `${file}-wal`]);
    } catch (error: unknown) {
      if (error instanceof Errno.ENOENT) throw new NoDatabaseError(error.message);
      throw error;
    }
  }

  async purge(): Promise<void> {
    try {
      const connection = (await this.connection()) as SQLite3Adapter;
      await connection.disconnectBang();
      await this.drop();
    } catch (error) {
      if (!(error instanceof NoDatabaseError)) throw error;
    } finally {
      await this.create();
      await (await this.connection()).reconnectBang();
    }
  }

  async structureDump(filename: string, extraFlags: string | string[] | null): Promise<void> {
    const args: string[] = [];
    if (extraFlags != null) args.push(...kernelArray(extraFlags));
    args.push(this.dbConfig.database as string);

    const { SchemaDumper } = await import("../schema-dumper.js");
    let ignoreTables = SchemaDumper.ignoreTables;
    if (ignoreTables.length > 0) {
      ignoreTables = (await (await this.connection()).dataSources()).filter((table) =>
        ignoreTables.some((pattern) => rbEqq(pattern, table)),
      );
      const condition = (
        await Promise.all(ignoreTables.map(async (table) => (await this.connection()).quote(table)))
      ).join(", ");
      args.push(
        `SELECT sql || ';' FROM sqlite_master WHERE tbl_name NOT IN (${condition}) ORDER BY tbl_name, type DESC, name`,
      );
    } else {
      args.push(".schema --nosys");
    }
    await this.runCmd("sqlite3", ...args, { out: filename });
  }

  async structureLoad(filename: string, extraFlags: string[] | null): Promise<void> {
    let flags: string | undefined;
    if (extraFlags != null) flags = extraFlags.join(" ");
    const childProcess = await getChildProcessAsync();
    const words = (flags ?? "").split(/\s+/).filter((word) => word !== "");
    const args = [...words, this.dbConfig.database as string];
    childProcess.spawnSync("sqlite3", args, { encoding: "utf8", in: filename });
  }

  override async checkCurrentProtectedEnvironmentBang(
    dbConfig: HashConfig,
    migrationClass: typeof BaseClass,
  ): Promise<void> {
    try {
      await super.checkCurrentProtectedEnvironmentBang(dbConfig, migrationClass);
    } catch (e) {
      if (!(e instanceof StatementInvalid)) throw e;
      const { ReadOnlyException } = await import("@blazetrails/sqlite3");
      if (!(e.cause instanceof ReadOnlyException)) throw e;
    }
  }

  /** @internal */
  protected override async establishConnection(
    config: DatabaseConfig = this.dbConfig,
  ): Promise<DatabaseAdapter> {
    await Base.establishConnection(config);
    return await (await this.connection()).connectBang();
  }
}

Tasks.SQLiteDatabaseTasks = SQLiteDatabaseTasks;
