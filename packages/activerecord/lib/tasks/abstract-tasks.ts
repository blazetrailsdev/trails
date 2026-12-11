import "../constants.abstract-tasks.generated.js";
import { ParameterFilter } from "@blazetrails/activesupport";
import { rbFSystem } from "@blazetrails/ruby-compat/kernel-system";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { AbstractAdapter } from "../connection-adapters/abstract-adapter.js";
import type { ConnectionPool } from "../connection-adapters/abstract/connection-pool.js";
import type { DatabaseConfig } from "../database-configurations/database-config.js";
import type { HashConfig } from "../database-configurations/hash-config.js";
import { Base } from "../base.js";
import { NoDatabaseError } from "../errors.js";
import { EnvironmentMismatchError, ProtectedEnvironmentError } from "../migration.js";
import { Tasks } from "../namespaces.js";

type ConfigHash = Record<string, unknown>;
type RunCmdArg = string | Record<string, string | null> | { out?: string };

export class AbstractTasks {
  /** @internal */
  protected readonly dbConfig: DatabaseConfig;
  /** @internal */
  protected readonly configurationHash: ConfigHash;

  static usingDatabaseConfigurations(): boolean {
    return true;
  }

  constructor(dbConfig: DatabaseConfig) {
    this.dbConfig = dbConfig;
    this.configurationHash = (dbConfig as HashConfig).configurationHash;
  }

  async charset(): Promise<string | null> {
    return (
      (await this.connection()) as AbstractAdapter & { encoding(): Promise<string> }
    ).encoding();
  }

  async collation(): Promise<string | null> {
    return (
      (await this.connection()) as AbstractAdapter & { collation(): Promise<string | null> }
    ).collation();
  }

  async checkCurrentProtectedEnvironmentBang(
    dbConfig: HashConfig,
    migrationClass: typeof Base,
  ): Promise<void> {
    await this.withTemporaryPool(dbConfig, migrationClass, async (pool) => {
      try {
        const migrationContext = pool.migrationContext;
        const current = migrationContext.currentEnvironment;
        const stored = await migrationContext.lastStoredEnvironment();

        if (await migrationContext.protectedEnvironment()) {
          throw new ProtectedEnvironmentError(stored!);
        }

        if (stored && stored !== current) {
          throw new EnvironmentMismatchError({ current, stored });
        }
      } catch (error) {
        if (!(error instanceof NoDatabaseError)) throw error;
      }
    });
  }

  /** @internal */
  protected async connection(): Promise<AbstractAdapter> {
    return await Base.leaseConnection();
  }

  /** @internal */
  protected async establishConnection(
    config: DatabaseConfig | ConfigHash = this.dbConfig,
  ): Promise<unknown> {
    return await Base.establishConnection(config);
  }

  /** @internal */
  protected configurationHashWithoutDatabase(): ConfigHash {
    return { ...this.configurationHash, database: null };
  }

  /** @internal */
  protected async runCmd(cmd: string, ...rest: RunCmdArg[]): Promise<void> {
    const opts = typeof rest.at(-1) === "string" || rest.length === 0 ? {} : rest.pop()!;
    const args = rest as string[];
    if (!(await rbFSystem(cmd, ...args, opts))) throw new RuntimeError(this.runCmdError(cmd, args));
  }

  /** @internal */
  protected runCmdError(cmd: string, args: string[]): string {
    let msg = "failed to execute:\n";
    msg += `${cmd} ${this.filterSensitiveArgs(args).join(" ")}\n\n`;
    msg += `Please check the output above for any errors and make sure that \`${cmd}\` is installed in your PATH and has proper permissions.\n\n`;
    return msg;
  }

  /** @internal */
  protected filterSensitiveArgs(args: string[]): string[] {
    const filtered = `--password=${ParameterFilter.FILTERED}`;
    return args.map((arg) => String(arg).replace(/^--password=[\s\S]+/, filtered));
  }

  /** @internal */
  protected async withTemporaryPool<T>(
    dbConfig: HashConfig,
    migrationClass: typeof Base,
    block: (pool: ConnectionPool) => Promise<T>,
    { clobber = false }: { clobber?: boolean } = {},
  ): Promise<T> {
    const originalDbConfig = migrationClass.connectionDbConfig();
    try {
      const pool = await migrationClass.connectionHandler.establishConnection(dbConfig, {
        clobber,
      });
      return await block(pool);
    } finally {
      await migrationClass.connectionHandler.establishConnection(originalDbConfig, { clobber });
    }
  }
}

Tasks.AbstractTasks = AbstractTasks;
