import {
  LockWaitTimeout,
  type AbstractAdapter as ConnectionAdapter,
  type Migration,
} from "@blazetrails/activerecord";
import { IsolatedExecutionState, Tryable, extractOptionsBang } from "@blazetrails/activesupport";
import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbInspect, rtest } from "@blazetrails/ruby-compat/object";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import { AbstractAdapter } from "./adapters/abstract-adapter.js";
import { MariaDBAdapter } from "./adapters/mariadb-adapter.js";
import { MySQLAdapter } from "./adapters/mysql-adapter.js";
import { PostgreSQLAdapter } from "./adapters/postgresql-adapter.js";
import { Checks } from "./checks.js";
import { StrongMigrations } from "./namespaces.js";
import { SafeMethods } from "./safe-methods.js";

type Block = () => unknown;

/** @noRailsEquivalent PERMANENT */
export type Connection = ConnectionAdapter & {
  beginDbTransaction(): Promise<void>;
  commitDbTransaction(): Promise<void>;
};

export interface Checker extends Included<typeof Checks>, Included<typeof SafeMethods> {}

export class Checker {
  static {
    include(this, Checks);
    include(this, SafeMethods);
  }

  direction?: "up" | "down";
  transactionDisabled!: boolean;
  timeoutsSet!: boolean;

  /** @internal */
  readonly _migration: Migration;
  /** @internal */
  _newTables!: string[];
  /** @internal */
  _newColumns!: [string, string][];
  private _committed!: boolean;
  private _skipRetries!: boolean;
  private _adapterChecked?: boolean;
  private _versionChecked?: boolean;
  private _lockTimeoutChecked?: boolean;
  private _transactionTimeoutSet?: boolean;
  private _adapter?: AbstractAdapter;

  static get safe(): boolean {
    return IsolatedExecutionState.get<boolean>("strong_migrations_safe") ?? false;
  }

  static set safe(value: boolean) {
    IsolatedExecutionState.set("strong_migrations_safe", value);
  }

  constructor(migration: Migration) {
    this._migration = migration;
    this.reset();
  }

  reset(): void {
    this._newTables = [];
    this._newColumns = [];
    this.timeoutsSet = false;
    this._committed = false;
    this.transactionDisabled = false;
    this._skipRetries = false;
  }

  /** @inventedArm fork — PERMANENT */
  static safetyAssured<T>(block: () => T): T {
    const previousValue = this.safe;
    return IsolatedExecutionState.fork("strong_migrations_safe", () => {
      this.safe = true;
      return rbEnsure(block, () => {
        this.safe = previousValue;
      });
    });
  }

  async perform(method: string, ...args: unknown[]): Promise<unknown> {
    const block = args.pop() as Block;
    if (await this.isSkip()) return await block();

    await this.checkAdapter();
    await this.checkVersionSupported();
    await this.setTimeouts();
    await this.checkLockTimeout();

    if (!this.isSafe() || this.isSafeByDefaultMethod(method)) {
      switch (method) {
        case "addCheckConstraint":
          await this.checkAddCheckConstraint(...args);
          break;
        case "addColumn":
          await this.checkAddColumn(...args);
          break;
        case "addExclusionConstraint":
          await this.checkAddExclusionConstraint(...args);
          break;
        case "addForeignKey":
          await this.checkAddForeignKey(...args);
          break;
        case "addIndex":
          await this.checkAddIndex(...args);
          break;
        case "addReference":
        case "addBelongsTo":
          await this.checkAddReference(method, ...args);
          break;
        case "addUniqueConstraint":
          await this.checkAddUniqueConstraint(...args);
          break;
        case "changeCheckConstraint":
          await this.checkChangeCheckConstraint(...args);
          break;
        case "changeForeignKey":
          await this.checkChangeForeignKey(...args);
          break;
        case "changeColumn":
          await this.checkChangeColumn(...args);
          break;
        case "changeColumnDefault":
          await this.checkChangeColumnDefault(...args);
          break;
        case "changeColumnNull":
          await this.checkChangeColumnNull(...args);
          break;
        case "changeTable":
          this.checkChangeTable();
          break;
        case "createJoinTable":
          this.checkCreateJoinTable(...args);
          break;
        case "createTable":
          this.checkCreateTable(...args);
          break;
        case "execute":
          this.checkExecute();
          break;
        case "removeColumn":
        case "removeColumns":
        case "removeTimestamps":
        case "removeReference":
        case "removeBelongsTo":
          this.checkRemoveColumn(method, ...args);
          break;
        case "removeIndex":
          await this.checkRemoveIndex(...args);
          break;
        case "renameColumn":
          this.checkRenameColumn();
          break;
        case "renameEnumValue":
          this.checkRenameEnumValue(...args);
          break;
        case "renameSchema":
          this.checkRenameSchema();
          break;
        case "renameTable":
          this.checkRenameTable();
          break;
        case "validateCheckConstraint":
          await this.checkValidateCheckConstraint();
          break;
        case "validateForeignKey":
          await this.checkValidateForeignKey();
          break;
        case "commitDbTransaction":
          this._committed = true;
          break;
      }

      if (!this.isSafe()) {
        for (const check of StrongMigrations.checks) {
          await check.call(this._migration, method, args);
        }
      }
    }

    let result: unknown;
    if (await this.isRetryLockTimeouts(method)) {
      result = await this.retryLockTimeouts(() => this.performMethod(method, ...args, block));
    } else {
      result = await this.performMethod(method, ...args, block);
    }

    if (
      StrongMigrations.autoAnalyze &&
      this.direction === "up" &&
      this.isAddsIndex(method, ...args)
    ) {
      await ((await this.adapter()) as MySQLAdapter | PostgreSQLAdapter).analyzeTable(
        args[0] as string,
      );
    }

    return result;
  }

  async performMethod(method: string, ...args: unknown[]): Promise<unknown> {
    const block = args.pop() as Block;
    if (
      StrongMigrations.removeInvalidIndexes &&
      this.direction === "up" &&
      method === "addIndex" &&
      (await this.isPostgresql())
    ) {
      await this.removeInvalidIndexIfNeeded(...args);
    }
    return await block();
  }

  async retryLockTimeouts<T>(
    options: { checkCommitted?: boolean } | (() => Promise<T>),
    block?: () => Promise<T>,
  ): Promise<T> {
    if (typeof options === "function") [options, block] = [{}, options];
    const { checkCommitted = false } = options;
    let retries = 0;
    for (;;) {
      try {
        return await block!();
      } catch (e) {
        if (!(e instanceof LockWaitTimeout)) throw e;
        if (retries < StrongMigrations.lockTimeoutRetries && !(checkCommitted && this._committed)) {
          retries += 1;
          const delay = StrongMigrations.lockTimeoutRetryDelay;
          this._migration.say(`Lock timeout. Retrying in ${delay} seconds...`);
          await rbFSleep(Number(delay));
          continue;
        }
        throw e;
      }
    }
  }

  isVersionSafe(): boolean {
    const version = this.version();
    return version != null && version <= StrongMigrations.startAfter;
  }

  async isSkip(): Promise<boolean> {
    return StrongMigrations.skippedDatabases.map(String).includes(await this.dbConfigName());
  }

  async setTransactionTimeout(): Promise<void> {
    if (this._transactionTimeoutSet !== undefined) return;

    if (StrongMigrations.transactionTimeout != null) {
      await (await this.adapter()).setTransactionTimeout(StrongMigrations.transactionTimeout);
    }

    this._transactionTimeoutSet = true;
  }

  /** @internal */
  async checkAdapter(): Promise<void> {
    if (this._adapterChecked !== undefined) return;

    if ((await this.adapter()).constructor === AbstractAdapter) {
      warn(
        `[strong_migrations] Unsupported adapter: ${(await this.connection()).adapterName}. Use StrongMigrations.skipDatabase(${rbInspect(await this.dbConfigName())}) to silence this warning.`,
      );
    }

    this._adapterChecked = true;
  }

  /** @internal */
  async checkVersionSupported(): Promise<void> {
    if (this._versionChecked !== undefined) return;

    const adapter = await this.adapter();
    const minVersion = adapter.minVersion();
    if (minVersion != null) {
      const version = await (adapter as MySQLAdapter | PostgreSQLAdapter).serverVersion();
      if (version.compare(new Gem.Version(minVersion))! < 0) {
        throw new StrongMigrations.UnsupportedVersion(
          `${adapter.name()} version (${version}) not supported in this version of Strong Migrations (${StrongMigrations.VERSION})`,
        );
      }
    }

    this._versionChecked = true;
  }

  /** @internal */
  async setTimeouts(): Promise<void> {
    if (this.timeoutsSet) return;

    if (StrongMigrations.statementTimeout != null) {
      await (await this.adapter()).setStatementTimeout(StrongMigrations.statementTimeout);
    }
    if (StrongMigrations.lockTimeout != null) {
      await (await this.adapter()).setLockTimeout(StrongMigrations.lockTimeout);
    }

    this.timeoutsSet = true;
  }

  /** @internal */
  async checkLockTimeout(): Promise<void> {
    if (this._lockTimeoutChecked !== undefined) return;

    if (StrongMigrations.lockTimeoutLimit != null && StrongMigrations.lockTimeoutLimit !== false) {
      await (await this.adapter()).checkLockTimeout(StrongMigrations.lockTimeoutLimit);
    }

    this._lockTimeoutChecked = true;
  }

  /** @internal */
  isSafe(): boolean {
    return (
      (this.constructor as typeof Checker).safe ||
      ENV["SAFETY_ASSURED"] != null ||
      (this.direction === "down" && !StrongMigrations.checkDown) ||
      this.isVersionSafe() ||
      this._migration.isReverting()
    );
  }

  /** @internal */
  version(): number | undefined {
    return this._migration.version;
  }

  /** @internal */
  async adapter(): Promise<AbstractAdapter> {
    if (this._adapter === undefined) {
      const connection = await this.connection();
      let cls: new (checker: Checker) => AbstractAdapter;
      if (/postg/i.test(connection.adapterName)) {
        cls = PostgreSQLAdapter;
      } else if (/mysql|trilogy/i.test(connection.adapterName)) {
        if (Tryable.try(connection, "isMariadb")) {
          cls = MariaDBAdapter;
        } else {
          cls = MySQLAdapter;
        }
      } else {
        cls = AbstractAdapter;
      }

      this._adapter = new cls(this);
    }
    return this._adapter;
  }

  /** @internal */
  async connection(): Promise<Connection> {
    return (await this._migration.connection) as Connection;
  }

  /** @internal */
  async dbConfigName(): Promise<string> {
    return (await this.connection()).pool.dbConfig.name!;
  }

  /** @internal */
  async isRetryLockTimeouts(method: string): Promise<boolean> {
    return (
      StrongMigrations.lockTimeoutRetries > 0 &&
      !(await this.isInTransaction()) &&
      method !== "transaction" &&
      !this._skipRetries
    );
  }

  /** @internal */
  async withoutRetries<T>(block: () => Promise<T>): Promise<T> {
    const previousValue = this._skipRetries;
    try {
      this._skipRetries = true;
      return await block();
    } finally {
      this._skipRetries = previousValue;
    }
  }

  /** @internal */
  isAddsIndex(method: string, ...args: unknown[]): boolean {
    switch (method) {
      case "addIndex":
        return true;
      case "addReference":
      case "addBelongsTo": {
        const options = extractOptionsBang(args);
        return rtest(Object.hasOwn(options, "index") ? options.index : true);
      }
      default:
        return false;
    }
  }

  /** @internal */
  async removeInvalidIndexIfNeeded(...args: unknown[]): Promise<void> {
    const options = extractOptionsBang(args) as { name?: string; algorithm?: string };

    if (args.length !== 2) return;

    const connection = await this.connection();
    const [table, columns] = args as [string, string | string[]];
    const indexName = Object.hasOwn(options, "name")
      ? options.name
      : connection.indexName(table, columns);

    if (
      !(await connection.indexExists(table, null, { ...options, name: indexName, valid: false }))
    ) {
      return;
    }

    this._migration.say("Attempting to remove invalid index");
    await this.withoutRetries(async () => {
      await this._migration.removeIndex(table, {
        name: indexName,
        ...("algorithm" in options ? { algorithm: options.algorithm } : {}),
      });
    });
  }
}
