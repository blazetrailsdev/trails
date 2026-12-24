/* eslint-disable unused-imports/no-unused-vars */
import type { AbstractAdapter as ConnectionAdapter, Result } from "@blazetrails/activerecord";
import type { Column } from "@blazetrails/activerecord/connection-adapters/column.js";
import { isPlainObject, stringifyKeys, type Duration } from "@blazetrails/activesupport";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { block as rbBlock, fetch } from "@blazetrails/ruby-compat/hash";
import type { Checker } from "../checker.js";
import { StrongMigrations, type TargetVersion, type Timeout } from "../namespaces.js";

/** @noRailsEquivalent PERMANENT */
export interface ColumnTypeOptions {
  limit?: number | null;
  precision?: number | null;
  scale?: number | null;
  null?: boolean;
  [key: string]: unknown;
}

export class AbstractAdapter {
  protected readonly _checker: Checker;

  constructor(checker: Checker) {
    this._checker = checker;
  }

  name(): string {
    return "Unknown";
  }

  minVersion(): string | null {
    return null;
  }

  async setStatementTimeout(timeout: Timeout): Promise<void> {}

  async setTransactionTimeout(timeout: Timeout): Promise<void> {}

  async setLockTimeout(timeout: Timeout): Promise<void> {}

  async checkLockTimeout(limit: number | Duration): Promise<void> {}

  isAddColumnDefaultSafe(): boolean {
    return false;
  }

  async isChangeTypeSafe(
    table: string,
    column: string,
    type: string,
    options: ColumnTypeOptions,
    existingColumn: Column,
    existingType: string,
  ): Promise<boolean> {
    return false;
  }

  rewriteBlocks(): string {
    return "reads and writes";
  }

  autoIncrementingTypes(): string[] {
    return ["primary_key"];
  }

  maxConstraintNameLength(): number | null {
    return null;
  }

  /** @internal */
  protected async connection(): Promise<ConnectionAdapter> {
    return await this._checker.connection();
  }

  /** @internal */
  protected async selectAll(statement: string): Promise<Result> {
    return await (await this.connection()).selectAll(statement);
  }

  /** @internal */
  protected async targetVersion(
    targetVersion: TargetVersion | null,
    block: () => Promise<string>,
  ): Promise<InstanceType<typeof Gem.Version>> {
    targetVersion ??= StrongMigrations.targetVersion;
    let version: string;
    if (targetVersion != null && StrongMigrations.isDeveloperEnv()) {
      if (isPlainObject(targetVersion)) {
        const dbConfigName = (await this.connection()).pool.dbConfig.name!;
        version = String(
          fetch(
            stringifyKeys(targetVersion),
            dbConfigName,
            rbBlock((): never => {
              throw new StrongMigrations.Error(
                `StrongMigrations.targetVersion is not configured for :${dbConfigName} database`,
              );
            }),
          ),
        );
      } else {
        version = String(targetVersion);
      }
    } else {
      version = await block();
    }
    return new Gem.Version(version);
  }
}
