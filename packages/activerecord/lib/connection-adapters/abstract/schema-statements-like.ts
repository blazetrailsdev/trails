import type {
  AddIndexOptions,
  AddReferenceOptions,
  ColumnOptions,
  ColumnType,
} from "./schema-definitions.js";

export interface SchemaStatementsLike {
  addColumn(
    tableName: string,
    columnName: string,
    type: ColumnType,
    options?: ColumnOptions,
  ): Promise<unknown>;
  removeColumn(
    tableName: string,
    columnName: string,
    type?: string,
    options?: { ifExists?: boolean },
  ): Promise<void>;
  removeColumns(
    tableName: string,
    ...columnsOrOptions: Array<string | ColumnOptions>
  ): Promise<void>;
  renameColumn(tableName: string, oldName: string, newName: string): Promise<void>;
  addIndex(
    tableName: string,
    columns: string | string[],
    options?: AddIndexOptions,
  ): Promise<unknown>;
  removeIndex(
    tableName: string,
    columnOrOptions?:
      | string
      | string[]
      | { column?: string | string[]; name?: string; ifExists?: boolean },
    options?: { column?: string | string[]; name?: string; ifExists?: boolean },
  ): Promise<unknown>;
  addReference(tableName: string, refName: string, options?: AddReferenceOptions): Promise<void>;
  removeReference(tableName: string, refName: string, options?: AddReferenceOptions): Promise<void>;
  addTimestamps(tableName: string, options?: ColumnOptions): Promise<void>;
  removeTimestamps(tableName: string, options?: ColumnOptions): Promise<void>;
  columnExists(
    tableName: string,
    columnName: string,
    type?: ColumnType,
    options?: Record<string, unknown>,
  ): Promise<boolean>;
  indexExists(
    tableName: string,
    columnName: string | string[],
    options?: Record<string, unknown>,
  ): Promise<boolean>;
  renameIndex(tableName: string, oldName: string, newName: string): Promise<void>;
  enableIndex(tableName: string, indexName: string): Promise<unknown>;
  disableIndex(tableName: string, indexName: string): Promise<unknown>;
  changeColumn(
    tableName: string,
    columnName: string,
    type: ColumnType,
    options?: ColumnOptions,
  ): Promise<void>;
  changeColumnDefault(
    tableName: string,
    columnName: string,
    defaultOrChanges: unknown,
  ): Promise<void>;
  changeColumnNull(
    tableName: string,
    columnName: string,
    null_: boolean,
    default_?: unknown,
  ): Promise<void>;
  addForeignKey(
    tableName: string,
    toTable: string,
    options?: Record<string, unknown>,
  ): Promise<void>;
  removeForeignKey(
    fromTable: string,
    toTable?: string | null,
    options?: Record<string, unknown>,
  ): Promise<void>;
  foreignKeyExists(
    fromTable: string,
    toTable?: string | null,
    options?: Record<string, unknown>,
  ): Promise<boolean>;
  addCheckConstraint(
    tableName: string,
    expression: string,
    options?: Record<string, unknown>,
  ): Promise<void>;
  removeCheckConstraint(
    tableName: string,
    expression?: string | null,
    options?: Record<string, unknown>,
  ): Promise<void>;
  checkConstraintExists(tableName: string, ...args: object[]): Promise<boolean>;
  primaryKey?(tableName: string): Promise<string | string[] | null>;
}
