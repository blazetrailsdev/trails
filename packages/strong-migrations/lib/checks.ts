import { Base, VERSION, type AbstractAdapter } from "@blazetrails/activerecord";
import {
  classify,
  extractOptionsBang,
  isPlainObject,
  transformKeys,
} from "@blazetrails/activesupport";
import { except } from "@blazetrails/ruby-compat/hash";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { rbInspect, rbObjAsString, rtest } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { MariaDBAdapter } from "./adapters/mariadb-adapter.js";
import { MySQLAdapter } from "./adapters/mysql-adapter.js";
import { PostgreSQLAdapter } from "./adapters/postgresql-adapter.js";
import type { Checker } from "./checker.js";
import { StrongMigrations } from "./namespaces.js";

type Options = Record<string, unknown>;

/** @internal */
async function checkAddCheckConstraint(this: Checker, ...args: unknown[]): Promise<void> {
  const options: Options = extractOptionsBang(args);
  const [table, expression] = args as [string, string];

  if (!this.isNewTable(table)) {
    if (
      (await this.isPostgresql()) &&
      options.validate !== false &&
      (this.arVersion() < 8.2 || options.enforced !== false)
    ) {
      const addOptions = { ...options, validate: false };
      const name =
        options.name ??
        (await this.connection()).checkConstraintOptions(table, expression, options).name;
      const validateOptions = { name };

      if (StrongMigrations.safeByDefault) {
        await this.safeAddCheckConstraint(
          ...(args as [string, string]),
          addOptions,
          validateOptions,
        );
        kernelThrow("safe");
      }

      this.raiseError("addCheckConstraint", {
        addCheckConstraintCode: this.commandStr("addCheckConstraint", [
          table,
          expression,
          addOptions,
        ]),
        validateCheckConstraintCode: this.commandStr("validateCheckConstraint", [
          table,
          validateOptions,
        ]),
      });
    } else if ((await this.isMysql()) || (await this.isMariadb())) {
      this.raiseError("addCheckConstraintMysql");
    }
  }
}

/** @internal */
async function checkAddColumn(this: Checker, ...args: unknown[]): Promise<void> {
  let options: Options = extractOptionsBang(args);
  const [table, column, type] = args as [string, string, string];
  const default_ = options.default;
  const adapter = await this.adapter();

  this._newColumns.push([String(table), String(column)]);

  let volatile = false;
  let append: string | undefined;
  if (
    default_ != null &&
    (!adapter.isAddColumnDefaultSafe() ||
      (volatile =
        (await this.isPostgresql()) &&
        String(type) === "uuid" &&
        typeof default_ !== "function" &&
        rbObjAsString(default_).includes("()") &&
        (await (adapter as PostgreSQLAdapter).isDefaultVolatile(default_))))
  ) {
    if (options.null === false) {
      options = except(options, "null");
      append = "\n\nThen add the NOT NULL constraint in separate migrations.";
    }

    this.raiseError("addColumnDefault", {
      addCommand: this.commandStr("addColumn", [table, column, type, except(options, "default")]),
      changeCommand: this.commandStr("changeColumnDefault", [table, column, default_]),
      removeCommand: this.commandStr("removeColumn", [table, column]),
      code: await this.backfillCode(table, column, default_, volatile),
      append,
      rewriteBlocks: adapter.rewriteBlocks(),
      defaultType: volatile ? "volatile" : "non-null",
    });
  } else if (typeof default_ === "function") {
    this.raiseError("addColumnDefaultCallable", {
      addCommand: this.commandStr("addColumn", [table, column, type, except(options, "default")]),
      changeCommand: this.commandStr("changeColumnDefault", [table, column, default_]),
      removeCommand: this.commandStr("removeColumn", [table, column]),
      defaultType: (await this.isPostgresql()) ? "volatile" : "an expression",
    });
  }

  if (String(type) === "json" && (await this.isPostgresql())) {
    this.raiseError("addColumnJson", {
      command: this.commandStr("addColumn", [table, column, "jsonb", options]),
    });
  }

  if (String(type) === "virtual" && rtest(options.stored)) {
    this.raiseError("addColumnGeneratedStored", { rewriteBlocks: adapter.rewriteBlocks() });
  }

  if (adapter.autoIncrementingTypes().includes(String(type))) {
    append =
      (await this.isMysql()) || (await this.isMariadb())
        ? "\n\nIf using statement-based replication, this can also generate different values on replicas."
        : "";
    this.raiseError("addColumnAutoIncrementing", {
      rewriteBlocks: adapter.rewriteBlocks(),
      append,
    });
  }

  await this.checkAlgorithmOption("addColumn", ...args, options);

  await this.checkLockOption("addColumn", ...args, options);
}

/** @internal */
async function checkAddExclusionConstraint(this: Checker, ...args: unknown[]): Promise<void> {
  const table = args[0];

  if (!this.isNewTable(table)) {
    this.raiseError("addExclusionConstraint");
  }
}

/** @internal */
async function checkAddForeignKey(this: Checker, ...args: unknown[]): Promise<void> {
  const options: Options = extractOptionsBang(args);
  const [fromTable, toTable] = args as [string, string];

  const validate = Object.hasOwn(options, "validate") ? options.validate : true;
  if (
    (await this.isPostgresql()) &&
    rtest(validate) &&
    (this.arVersion() < 8.2 || options.enforced !== false)
  ) {
    if (StrongMigrations.safeByDefault) {
      await this.safeAddForeignKey(...(args as [string, string]), options);
      kernelThrow("safe");
    }

    this.raiseError("addForeignKey", {
      addForeignKeyCode: this.commandStr("addForeignKey", [
        fromTable,
        toTable,
        { ...options, validate: false },
      ]),
      validateForeignKeyCode: this.commandStr("validateForeignKey", [fromTable, toTable]),
    });
  } else if ((await this.isMysql()) || (await this.isMariadb())) {
    this.raiseError("addForeignKeyMysql", {
      addForeignKeyCode: this.commandStr("addForeignKey", [fromTable, toTable, options]),
      removeForeignKeyCode: this.commandStr("removeForeignKey", [fromTable, toTable, options]),
    });
  }
}

/** @internal */
async function checkAddIndex(this: Checker, ...args: unknown[]): Promise<void> {
  const options: Options = extractOptionsBang(args);
  const [table, columns] = args as [string, string | string[]];

  if (Array.isArray(columns) && columns.length > 3 && !rtest(options.unique)) {
    this.raiseError("addIndexColumns", { header: "Best practice" });
  }

  if (
    (await this.isPostgresql()) &&
    options.algorithm !== "concurrently" &&
    !this.isNewTable(table)
  ) {
    if (await ((await this.adapter()) as PostgreSQLAdapter).isPartitionedTable(table)) {
      this.raiseError("addIndexPartitioned");
    }

    if (StrongMigrations.safeByDefault) {
      await this.safeAddIndex(...args, options);
      kernelThrow("safe");
    }

    this.raiseError("addIndex", {
      command: this.commandStr("addIndex", [
        table,
        columns,
        { ...options, algorithm: "concurrently" },
      ]),
    });
  }

  await this.checkAlgorithmOption("addIndex", ...args, options);

  await this.checkLockOption("addIndex", ...args, options);
}

/** @internal */
async function checkAddReference(this: Checker, method: string, ...args: unknown[]): Promise<void> {
  let options: Options = { ...extractOptionsBang(args) };
  const [table, reference] = args as [string, string];

  if (await this.isPostgresql()) {
    const indexValue = Object.hasOwn(options, "index") ? options.index : true;
    const concurrentlySet = isPlainObject(indexValue) && indexValue.algorithm === "concurrently";
    const indexUnsafe = rtest(indexValue) && !concurrentlySet;

    const foreignKeyValue = options.foreignKey;
    const validateFalse = isPlainObject(foreignKeyValue) && foreignKeyValue.validate === false;
    const enforcedFalse =
      this.arVersion() >= 8.2 &&
      isPlainObject(foreignKeyValue) &&
      foreignKeyValue.enforced === false;
    const foreignKeyUnsafe = rtest(foreignKeyValue) && !(validateFalse || enforcedFalse);

    if (indexUnsafe || foreignKeyUnsafe) {
      if (isPlainObject(indexValue)) {
        options = { ...options, index: { ...indexValue, algorithm: "concurrently" } };
      } else if (rtest(indexValue)) {
        options = { ...options, index: { algorithm: "concurrently" } };
      }

      if (StrongMigrations.safeByDefault) {
        await this.safeAddReference(...(args as [string, string]), options);
        kernelThrow("safe");
      }

      let headline: string;
      let append: string | undefined;
      if (foreignKeyUnsafe) {
        delete options.foreignKey;
        headline = "Adding a foreign key blocks writes on both tables.";
        append = "\n\nThen add the foreign key in separate migrations.";
      } else {
        headline = "Adding an index non-concurrently locks the table.";
      }

      this.raiseError("addReference", {
        headline,
        command: this.commandStr(method, [table, reference, options]),
        append,
      });
    }
  } else if ((await this.isMysql()) || (await this.isMariadb())) {
    if (rtest(options.foreignKey)) {
      this.raiseError("addReference", {
        headline: "Adding a foreign key blocks writes on both tables.",
        command: this.commandStr(method, [table, reference, except(options, "foreignKey")]),
        append: "\n\nThen add the foreign key in a separate migration.",
      });
    }
  }

  await this.checkAlgorithmOption("addReference", ...args, options);

  await this.checkLockOption("addReference", ...args, options);

  if (((await this.isMysql()) || (await this.isMariadb())) && !this.isNewTable(table)) {
    let indexValue = options.index;
    const copySet = isPlainObject(indexValue) && indexValue.algorithm === "copy";
    if (copySet) {
      indexValue = except(indexValue as Options, "algorithm");
      if (Object.keys(indexValue as Options).length === 0) {
        options = except(options, "index");
      } else {
        options = { ...options, index: indexValue };
      }
      this.raiseError("copyAlgorithm", {
        command: this.commandStr("addReference", [...args, options]),
      });
    }

    if (this.arVersion() >= 8.2) {
      const lock = isPlainObject(indexValue) && indexValue.lock;
      if (["shared", "exclusive"].includes(lock as string)) {
        indexValue = except(indexValue as Options, "lock");
        if (Object.keys(indexValue as Options).length === 0) {
          options = except(options, "index");
        } else {
          options = { ...options, index: indexValue };
        }
        this.raiseError("lockOption", {
          command: this.commandStr(method, [...args, options]),
          lockType: String(lock),
          lockBlocks: lock === "shared" ? "reads" : "reads and writes",
        });
      }
    }
  }
}

/** @internal */
async function checkAddUniqueConstraint(this: Checker, ...args: unknown[]): Promise<void> {
  extractOptionsBang(args);
  const [table, column] = args as [string, string | string[] | undefined];

  if (column != null && !this.isNewTable(table)) {
    const indexName = (await this.connection()).indexName(table, { column });
    this.raiseError("addUniqueConstraint", {
      indexCommand: this.commandStr("addIndex", [
        table,
        column,
        { unique: true, algorithm: "concurrently" },
      ]),
      constraintCommand: this.commandStr("addUniqueConstraint", [
        table,
        undefined,
        { usingIndex: indexName },
      ]),
      removeCommand: this.commandStr("removeUniqueConstraint", [table, column]),
    });
  }
}

/** @internal */
async function checkChangeCheckConstraint(this: Checker, ...args: unknown[]): Promise<void> {
  const options: Options = extractOptionsBang(args);

  if ((await this.isPostgresql()) && this.arVersion() >= 8.2 && rtest(options.enforced)) {
    this.raiseError("changeCheckConstraint");
  }
}

/** @internal */
async function checkChangeForeignKey(this: Checker, ...args: unknown[]): Promise<void> {
  const options: Options = extractOptionsBang(args);

  if ((await this.isPostgresql()) && this.arVersion() >= 8.2 && rtest(options.enforced)) {
    this.raiseError("changeForeignKey");
  }
}

/** @internal */
async function checkChangeColumn(this: Checker, ...args: unknown[]): Promise<void> {
  const options: Options = extractOptionsBang(args);
  const [table, column, type] = args as [string, string, string];
  const adapter = await this.adapter();

  let safe = false;
  let tableColumns: Awaited<ReturnType<AbstractAdapter["columns"]>>;
  try {
    tableColumns = await (await this.connection()).columns(table);
  } catch (e) {
    if (!(e instanceof StandardError)) throw e;
    tableColumns = [];
  }
  const existingColumn = tableColumns.find((c) => String(c.name) === String(column));
  if (existingColumn) {
    const existingType = existingColumn.sqlType!.replace(/\(\d+(,\d+)?\)/, "");
    safe = await adapter.isChangeTypeSafe(
      table,
      column,
      type,
      options,
      existingColumn,
      existingType,
    );
  }

  if (safe && existingColumn!.null && options.null === false) {
    this.raiseError("changeColumnWithNotNull");
  }

  if (!safe) this.raiseError("changeColumn", { rewriteBlocks: adapter.rewriteBlocks() });

  if (await this.isPostgresql()) {
    const constraints = await (adapter as PostgreSQLAdapter).constraints(table, column);
    if (constraints.length > 0) {
      const changeCommands: string[] = [];
      constraints.forEach((c) => {
        changeCommands.push(
          this.commandStr("removeCheckConstraint", [table, c.expression, { name: c.name }]),
        );
      });
      changeCommands.push(this.commandStr("changeColumn", [...args, options]));
      constraints.forEach((c) => {
        changeCommands.push(
          this.commandStr("addCheckConstraint", [
            table,
            c.expression,
            { name: c.name, validate: false },
          ]),
        );
      });

      const validateCommands: string[] = [];
      constraints.forEach((c) => {
        validateCommands.push(
          this.commandStr("validateCheckConstraint", [table, { name: c.name }]),
        );
      });

      this.raiseError("changeColumnConstraint", {
        changeColumnCode: changeCommands.join("\n    "),
        validateConstraintCode: validateCommands.join("\n    "),
      });
    }
  }

  await this.checkAlgorithmOption("changeColumn", ...args, options);

  await this.checkLockOption("changeColumn", ...args, options);
}

/** @internal */
async function checkChangeColumnDefault(this: Checker, ...args: unknown[]): Promise<void> {
  const [table, column] = args;

  const partialInserts = Base.partialInserts;

  if (partialInserts && !this.isNewColumn(table, column)) {
    this.raiseError("changeColumnDefault", { config: "partialInserts" });
  }
}

/** @internal */
async function checkChangeColumnNull(this: Checker, ...args: unknown[]): Promise<void> {
  const [table, column, null_, default_] = args as [string, string, unknown, unknown];
  const adapter = await this.adapter();
  if (!rtest(null_)) {
    if (await this.isPostgresql()) {
      const connection = await this.connection();
      const constraints = await connection.checkConstraints(table);
      const safe = constraints.some(
        (c) =>
          rtest(c.options.validate) &&
          (c.expression === `${column} IS NOT NULL` ||
            c.expression === `${connection.quoteColumnName(column)} IS NOT NULL`),
      );

      if (!safe) {
        const expression = `${await this.quoteColumnIfNeeded(column)} IS NOT NULL`;

        let constraintName = `${table}_${column}_null`;
        if (
          adapter.maxConstraintNameLength() != null &&
          new TextEncoder().encode(constraintName).length > adapter.maxConstraintNameLength()!
        ) {
          constraintName = connection.checkConstraintOptions(table, expression, {}).name as string;

          if (StrongMigrations.safeByDefault) {
            constraintName = constraintName.replace("rails", "strong_migrations");
          }
        }

        const addArgs = [table, expression, { name: constraintName, validate: false }];
        const validateArgs = [table, { name: constraintName }];
        const changeArgs = [table, column, null_];
        const removeArgs = [table, undefined, { name: constraintName }];

        if (StrongMigrations.safeByDefault) {
          await this.safeChangeColumnNull(
            addArgs,
            validateArgs,
            changeArgs,
            removeArgs,
            table,
            column,
            default_,
            constraints,
          );
          kernelThrow("safe");
        }

        const addConstraintCode = this.commandStr("addCheckConstraint", addArgs);

        let upCode = this.commandStr("validateCheckConstraint", validateArgs);
        upCode += `\n    ${this.commandStr("changeColumnNull", changeArgs)}`;
        upCode += `\n    ${this.commandStr("removeCheckConstraint", removeArgs)}`;
        const downCode = `${addConstraintCode}\n    ${this.commandStr("changeColumnNull", [table, column, true])}`;
        const validateConstraintCode = `async up(): Promise<void> {\n    ${upCode}\n  }\n\n  async down(): Promise<void> {\n    ${downCode}\n  }`;

        this.raiseError("changeColumnNullPostgresql", {
          addConstraintCode,
          validateConstraintCode,
        });
      }
    } else if ((await this.isMysql()) || (await this.isMariadb())) {
      if (!(await (adapter as MySQLAdapter).isStrictMode())) {
        this.raiseError("changeColumnNullMysql");
      }
    }

    if (default_ != null) {
      this.raiseError("changeColumnNull", {
        code: await this.backfillCode(table, column, default_),
      });
    }
  }
}

/** @internal */
function checkChangeTable(this: Checker): void {
  this.raiseError("changeTable", { header: "Possibly dangerous operation" });
}

/** @internal */
function checkCreateJoinTable(this: Checker, ...args: unknown[]): void {
  const options: Options = extractOptionsBang(args);

  if (rtest(options.force)) this.raiseError("createTable");
}

/** @internal */
function checkCreateTable(this: Checker, ...args: unknown[]): void {
  const options: Options = extractOptionsBang(args);
  const [table] = args;

  if (rtest(options.force)) this.raiseError("createTable");

  this._newTables.push(String(table));
}

/** @internal */
function checkExecute(this: Checker): void {
  this.raiseError("execute", { header: "Possibly dangerous operation" });
}

/** @internal */
function checkRemoveColumn(this: Checker, method: string, ...args: unknown[]): void {
  let columns: unknown[];
  switch (method) {
    case "removeTimestamps":
      columns = ["created_at", "updated_at"];
      break;
    case "removeColumn":
      columns = [args[1]];
      break;
    case "removeColumns":
      if (isPlainObject(args.at(-1))) {
        columns = args.slice(1, -1);
      } else {
        columns = args.slice(1);
      }
      break;
    default: {
      const options = (args[2] ?? {}) as Options;
      const reference = args[1];
      const cols: string[] = [];
      if (rtest(options.polymorphic)) cols.push(`${reference}_type`);
      cols.push(`${reference}_id`);
      columns = cols;
    }
  }

  const code = `static {\n    this.ignoredColumns = [...this.ignoredColumns, ${columns.map((c) => JSON.stringify(String(c))).join(", ")}];\n  }`;

  this.raiseError("removeColumn", {
    model: this.modelName(args[0]),
    code,
    command: this.commandStr(method, args),
    columnSuffix: columns.length > 1 ? "s" : "",
  });
}

/** @internal */
async function checkRemoveIndex(this: Checker, ...args: unknown[]): Promise<void> {
  const options: Options = extractOptionsBang(args);
  const [table] = args as [string];

  if (
    (await this.isPostgresql()) &&
    options.algorithm !== "concurrently" &&
    !this.isNewTable(table) &&
    !(await ((await this.adapter()) as PostgreSQLAdapter).isPartitionedTable(table))
  ) {
    if (!StrongMigrations.safeByDefault) args = args.slice(0, 2);

    if (StrongMigrations.safeByDefault) {
      await this.safeRemoveIndex(...args, options);
      kernelThrow("safe");
    }

    this.raiseError("removeIndex", {
      command: this.commandStr("removeIndex", [...args, { ...options, algorithm: "concurrently" }]),
    });
  }

  await this.checkAlgorithmOption("removeIndex", ...args, options);

  await this.checkLockOption("removeIndex", ...args, options);
}

/** @internal */
function checkRenameColumn(this: Checker): void {
  this.raiseError("renameColumn");
}

/** @internal */
function checkRenameEnumValue(this: Checker, ...args: unknown[]): void {
  const options: Options = extractOptionsBang(args);
  const [typeName] = args;

  this.raiseError("renameEnumValue", {
    command: this.commandStr("addEnumValue", [typeName, options.to, { after: options.from }]),
  });
}

/** @internal */
function checkRenameSchema(this: Checker): void {
  this.raiseError("renameSchema");
}

/** @internal */
function checkRenameTable(this: Checker): void {
  this.raiseError("renameTable");
}

/** @internal */
async function checkValidateCheckConstraint(this: Checker): Promise<void> {
  if (
    (await this.isPostgresql()) &&
    (await ((await this.adapter()) as PostgreSQLAdapter).isWritesBlocked())
  ) {
    this.raiseError("validateCheckConstraint");
  }
}

/** @internal */
async function checkValidateForeignKey(this: Checker): Promise<void> {
  if (
    (await this.isPostgresql()) &&
    (await ((await this.adapter()) as PostgreSQLAdapter).isWritesBlocked())
  ) {
    this.raiseError("validateForeignKey");
  }
}

/** @internal */
async function isPostgresql(this: Checker): Promise<boolean> {
  return (await this.adapter()).constructor === PostgreSQLAdapter;
}

/** @internal */
async function isMysql(this: Checker): Promise<boolean> {
  return (await this.adapter()).constructor === MySQLAdapter;
}

/** @internal */
async function isMariadb(this: Checker): Promise<boolean> {
  return (await this.adapter()).constructor === MariaDBAdapter;
}

/** @internal */
function arVersion(): number {
  return parseFloat(VERSION.STRING);
}

/** @internal */
function raiseError(
  this: Checker,
  messageKey: string,
  {
    header,
    append,
    ...vars
  }: { header?: string; append?: string; [name: string]: string | undefined } = {},
): void {
  if (!StrongMigrations.isCheckEnabled(messageKey, { version: this.version() })) return;

  let message = StrongMigrations.errorMessages[messageKey] ?? "Missing message";
  if (append != null) message = message + append;

  vars.migrationName = this._migration.constructor.name;
  vars.migrationSuffix = this.migrationSuffix();
  vars.baseModel = "ApplicationRecord";

  if (message.includes("%")) {
    message = format(
      message.replace(/%(?!\{)/g, "%%"),
      transformKeys(vars, (k) => `:${k}`),
    );
  }
  this._migration.stopBang(message, { header: header ?? "Dangerous operation detected" });
}

/** @internal */
async function checkAlgorithmOption(
  this: Checker,
  method: string,
  ...args: unknown[]
): Promise<void> {
  const options: Options = extractOptionsBang(args);
  if (
    ((await this.isMysql()) || (await this.isMariadb())) &&
    options.algorithm === "copy" &&
    !this.isNewTable(args[0]) &&
    (this.arVersion() >= 8.2 || method === "addIndex")
  ) {
    this.raiseError("copyAlgorithm", {
      command: this.commandStr(method, [...args, except(options, "algorithm")]),
    });
  }
}

/** @internal */
async function checkLockOption(this: Checker, method: string, ...args: unknown[]): Promise<void> {
  const options: Options = extractOptionsBang(args);
  if (
    ((await this.isMysql()) || (await this.isMariadb())) &&
    ["shared", "exclusive"].includes(options.lock as string) &&
    !this.isNewTable(args[0]) &&
    this.arVersion() >= 8.2
  ) {
    this.raiseError("lockOption", {
      command: this.commandStr(method, [...args, except(options, "lock")]),
      lockType: String(options.lock),
      lockBlocks: options.lock === "shared" ? "reads" : "reads and writes",
    });
  }
}

/** @internal */
async function constraintStr(
  this: Checker,
  statement: string,
  identifiers: string[],
): Promise<string> {
  const connection = await this.connection();
  return format(statement, ...identifiers.map((v) => connection.quoteTableName(v)));
}

/** @internal */
function safetyAssuredStr(code: string): string {
  return `await this.safetyAssured(async () => {\n      await this.execute(${JSON.stringify(code)});\n    });`;
}

/** @internal */
function commandStr(this: Checker, command: string, args: unknown[]): string {
  const strArgs = args.slice(0, -1).map((a) => inspect(a));

  const lastArg = args.at(-1);
  if (isPlainObject(lastArg)) {
    if (Object.keys(lastArg).length > 0) {
      strArgs.push(inspect(lastArg));
    }
  } else {
    strArgs.push(inspect(lastArg));
  }

  return `await this.${command}(${strArgs.join(", ")});`;
}

/** @internal */
async function backfillCode(
  this: Checker,
  table: string,
  column: string,
  default_: unknown,
  function_ = false,
): Promise<string> {
  const model = this.modelName(table);
  if (function_) {
    const updateExpr = `${await this.quoteColumnIfNeeded(column)} = ${default_}`;
    return `await ${model}.unscoped().inBatches({ of: 10000 }, async (relation) => {\n      await relation.where(${inspect({ [column]: null })}).updateAll(${inspect(updateExpr)});\n      await new Promise((resolve) => setTimeout(resolve, 10));\n    });`;
  } else {
    return `await ${model}.unscoped().inBatches({ of: 10000 }, async (relation) => {\n      await relation.where(${inspect({ [column]: null })}).updateAll(${inspect({ [column]: default_ })});\n      await new Promise((resolve) => setTimeout(resolve, 10));\n    });`;
  }
}

/** @internal */
async function quoteColumnIfNeeded(this: Checker, column: string): Promise<string> {
  return /^[a-z0-9_]+$/.test(String(column))
    ? column
    : (await this.connection()).quoteColumnName(column);
}

/** @internal */
function isNewTable(this: Checker, table: unknown): boolean {
  return this._newTables.includes(String(table));
}

/** @internal */
function isNewColumn(this: Checker, table: unknown, column: unknown): boolean {
  return (
    this.isNewTable(table) ||
    this._newColumns.some(([t, c]) => t === String(table) && c === String(column))
  );
}

/** @internal */
function migrationSuffix(): string {
  return `.get(${VERSION.MAJOR}.${VERSION.MINOR})`;
}

/** @internal */
function modelName(table: unknown): string {
  return classify(String(table));
}

/** @noRailsEquivalent PERMANENT */
export function inspect(value: unknown): string {
  if (typeof value === "function") return '() => "..."';
  if (typeof value === "string") return JSON.stringify(value);
  if (value === null || ["undefined", "number", "boolean"].includes(typeof value)) {
    return String(value);
  }
  if (typeof value === "bigint") return `${value}n`;
  if (value instanceof Date) return `new Date(${JSON.stringify(value.toISOString())})`;
  if (Array.isArray(value)) return `[${value.map((v) => inspect(v)).join(", ")}]`;
  if (isPlainObject(value)) {
    const pairs = Object.entries(value).map(([k, v]) => {
      return `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${inspect(v)}`;
    });
    return pairs.length === 0 ? "{}" : `{ ${pairs.join(", ")} }`;
  }
  const tag = (value as { [Symbol.toStringTag]?: string })[Symbol.toStringTag];
  if (tag?.startsWith("Temporal.")) return `${tag}.from(${JSON.stringify(String(value))})`;
  return rbInspect(value);
}

export const Checks = {
  checkAddCheckConstraint,
  checkAddColumn,
  checkAddExclusionConstraint,
  checkAddForeignKey,
  checkAddIndex,
  checkAddReference,
  checkAddUniqueConstraint,
  checkChangeCheckConstraint,
  checkChangeForeignKey,
  checkChangeColumn,
  checkChangeColumnDefault,
  checkChangeColumnNull,
  checkChangeTable,
  checkCreateJoinTable,
  checkCreateTable,
  checkExecute,
  checkRemoveColumn,
  checkRemoveIndex,
  checkRenameColumn,
  checkRenameEnumValue,
  checkRenameSchema,
  checkRenameTable,
  checkValidateCheckConstraint,
  checkValidateForeignKey,
  isPostgresql,
  isMysql,
  isMariadb,
  arVersion,
  raiseError,
  checkAlgorithmOption,
  checkLockOption,
  constraintStr,
  safetyAssuredStr,
  commandStr,
  backfillCode,
  quoteColumnIfNeeded,
  isNewTable,
  isNewColumn,
  migrationSuffix,
  modelName,
};
