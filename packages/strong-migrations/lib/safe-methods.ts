import { Base } from "@blazetrails/activerecord";
import type { CheckConstraintDefinition } from "@blazetrails/activerecord/connection-adapters/abstract/schema-definitions.js";
import { extractOptionsBang, isPlainObject, pluralize } from "@blazetrails/activesupport";
import { except, slice } from "@blazetrails/ruby-compat/hash";
import { rtest } from "@blazetrails/ruby-compat/object";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import type { Checker } from "./checker.js";
import { StrongMigrations } from "./namespaces.js";

type Options = Record<string, unknown>;
type MigrationMethod = (...args: unknown[]) => Promise<unknown>;

export function isSafeByDefaultMethod(this: Checker, method: string): boolean {
  return (
    StrongMigrations.safeByDefault &&
    !this.isVersionSafe() &&
    [
      "addIndex",
      "addBelongsTo",
      "addReference",
      "removeIndex",
      "addForeignKey",
      "addCheckConstraint",
      "changeColumnNull",
    ].includes(method)
  );
}

export async function safeAddIndex(this: Checker, ...args: unknown[]): Promise<void> {
  const options: Options = extractOptionsBang(args);
  await this.disableTransaction();
  await (this._migration.addIndex as MigrationMethod)(...args, {
    ...options,
    algorithm: "concurrently",
  });
}

export async function safeRemoveIndex(this: Checker, ...args: unknown[]): Promise<void> {
  const options: Options = extractOptionsBang(args);
  await this.disableTransaction();
  await (this._migration.removeIndex as MigrationMethod)(...args, {
    ...options,
    algorithm: "concurrently",
  });
}

export async function safeAddReference(
  this: Checker,
  table: string,
  reference: string,
  ...args: unknown[]
): Promise<void> {
  const options: Options = { ...extractOptionsBang(args) };
  await this._migration.reversible(async (dir) => {
    await dir.up(async () => {
      await this.disableTransaction();
      const foreignKey = options.foreignKey;
      delete options.foreignKey;
      await (this._migration.addReference as MigrationMethod)(table, reference, ...args, options);
      if (rtest(foreignKey)) {
        const name =
          isPlainObject(foreignKey) && foreignKey.toTable != null
            ? (foreignKey.toTable as string)
            : Base.pluralizeTableNames
              ? pluralize(String(reference))
              : reference;

        const foreignKeyOpts = isPlainObject(foreignKey) ? except(foreignKey, "toTable") : {};
        if (reference != null) {
          await this._migration.addForeignKey(table, name, {
            column: `${reference}_id`,
            ...foreignKeyOpts,
          });
        } else {
          await this._migration.addForeignKey(table, name, foreignKeyOpts);
        }
      }
    });
    await dir.down(async () => {
      await this._migration.removeReference(table, reference);
    });
  });
}

export async function safeAddForeignKey(
  this: Checker,
  fromTable: string,
  toTable: string,
  ...args: unknown[]
): Promise<void> {
  const options: Options = extractOptionsBang(args);
  await this._migration.reversible(async (dir) => {
    await dir.up(async () => {
      if (
        !(await (
          await this.connection()
        ).foreignKeyExists(fromTable, toTable, { ...options, validate: false }))
      ) {
        await (this._migration.addForeignKey as MigrationMethod)(fromTable, toTable, ...args, {
          ...options,
          validate: false,
        });
      }
      await this.disableTransaction();
      await this._migration.validateForeignKey(
        fromTable,
        toTable,
        slice(options, "column", "name"),
      );
    });
    await dir.down(async () => {
      await this._migration.removeForeignKey(fromTable, toTable, slice(options, "column", "name"));
    });
  });
}

export async function safeAddCheckConstraint(
  this: Checker,
  table: string,
  expression: string,
  ...args: unknown[]
): Promise<void> {
  const validateOptions = args.pop() as Options;
  const addOptions = args.pop() as Options;
  await this._migration.reversible(async (dir) => {
    await dir.up(async () => {
      if (
        !(await (await this.connection()).checkConstraints(table)).some(
          (c) => c.options.name === validateOptions.name && !rtest(c.options.validate),
        )
      ) {
        await (this._migration.addCheckConstraint as MigrationMethod)(
          table,
          expression,
          ...args,
          addOptions,
        );
      }
      await this.disableTransaction();
      await this._migration.validateCheckConstraint(table, validateOptions);
    });
    await dir.down(async () => {
      await this._migration.removeCheckConstraint(
        table,
        expression,
        except(addOptions, "validate"),
      );
    });
  });
}

export async function safeChangeColumnNull(
  this: Checker,
  addArgs: unknown[],
  validateArgs: unknown[],
  changeArgs: unknown[],
  removeArgs: unknown[],
  table: string,
  column: string,
  default_: unknown,
  constraints: CheckConstraintDefinition[],
): Promise<void> {
  await this._migration.reversible(async (dir) => {
    await dir.up(async () => {
      if (default_ != null) {
        if ((await this.connection()).pool !== Base.connectionPool()) {
          this.raiseError("changeColumnNull", {
            code: await this.backfillCode(table, column, default_),
          });
        }

        const model = class extends Base {
          static {
            this.tableName = table;
          }

          static override toString(): string {
            return "Backfill";
          }
        };

        const updateSql = await model.connectionPool().withConnection(async (c) => {
          const quotedColumn = c.quoteColumnName(column);
          const quotedDefault = c.quoteDefaultExpression(
            default_,
            await c.columnFor(table, column),
          );
          return `${quotedColumn} = ${quotedDefault}`;
        });

        this._migration.say("Backfilling default");
        await this.disableTransaction();
        await model.unscoped().inBatches({ of: 10000 }, async (relation) => {
          await relation.where({ [column]: null }).updateAll(updateSql);
          await rbFSleep(0.01);
        });
      }

      const addOptions: Options = extractOptionsBang(addArgs);
      const validateOptions: Options = extractOptionsBang(validateArgs);
      const removeOptions: Options = extractOptionsBang(removeArgs);

      if (
        !constraints.some(
          (c) => c.options.name === validateOptions.name && !rtest(c.options.validate),
        )
      ) {
        await (this._migration.addCheckConstraint as MigrationMethod)(...addArgs, addOptions);
      }
      await this.disableTransaction();

      const connection = await this.connection();
      await connection.beginDbTransaction();
      await (this._migration.validateCheckConstraint as MigrationMethod)(
        ...validateArgs,
        validateOptions,
      );
      await (this._migration.changeColumnNull as MigrationMethod)(...changeArgs);
      await (this._migration.removeCheckConstraint as MigrationMethod)(
        ...removeArgs,
        removeOptions,
      );
      await connection.commitDbTransaction();
    });
    await dir.down(async () => {
      const downArgs = changeArgs.slice();
      downArgs[2] = true;
      await (this._migration.changeColumnNull as MigrationMethod)(...downArgs);
    });
  });
}

export async function disableTransaction(this: Checker): Promise<void> {
  if ((await this.isInTransaction()) && !this.transactionDisabled) {
    await (await this.connection()).commitDbTransaction();
    this.transactionDisabled = true;
  }
}

export async function isInTransaction(this: Checker): Promise<boolean> {
  return (await this.connection()).openTransactions() > 0;
}

export const SafeMethods = {
  isSafeByDefaultMethod,
  safeAddIndex,
  safeRemoveIndex,
  safeAddReference,
  safeAddForeignKey,
  safeAddCheckConstraint,
  safeChangeColumnNull,
  disableTransaction,
  isInTransaction,
};
