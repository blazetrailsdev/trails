import { isClassPathPending } from "@blazetrails/ruby-compat/classpath";
import { type Hash, fetch, hashAref, block as rbBlock } from "@blazetrails/ruby-compat/hash";
import { rbObjAsString, rbClassSuperclass, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { ActiveRecord } from "./namespaces.js";
import { Thread } from "@blazetrails/ruby-compat/thread";
import * as ModelSchemaModule from "./model-schema.js";
import type { Base } from "./base.js";
import { Nodes, sql as arelSql } from "@blazetrails/arel";
import { indexBy, kernelArray, pluralize, underscore } from "@blazetrails/activesupport";
import {
  AttributeSetBuilder,
  YAMLEncoder,
  type AttributeSet,
  type ValueType,
} from "@blazetrails/activemodel";
import {
  classAttribute,
  delegate,
  included,
  moduleParent,
  moduleParents,
} from "@blazetrails/activesupport";
import { isBaseClass, baseClass } from "./inheritance.js";
import { singularize } from "@blazetrails/activesupport";
import { TableNotSpecified } from "./errors.js";
import { ArgumentError } from "@blazetrails/activemodel";
import { NullColumn, type Column } from "./connection-adapters/column.js";
import { isConnected } from "./connection-handling.js";

function reflectionAdapter(klass: any): any {
  const pool = klass.connectionPool();
  return pool.withConnectionSync((connection: any) => connection);
}

/** @internal */
function ownSchemaMemo<K extends keyof SchemaHost>(
  host: SchemaHost,
  key: K,
): SchemaHost[K] | undefined {
  return Object.hasOwn(host, key) ? host[key] : undefined;
}

/** @internal */
function computeTableName(this: SchemaKlass): string | null {
  if (isBaseClass(this)) {
    const contained = containedTableNamePrefix.call(this);
    const pluralizes = this.pluralizeTableNames ?? true;
    return `${fullTableNamePrefix.call(this) ?? ""}${contained}${undecoratedTableName(
      String(this.modelName),
      pluralizes,
    )}${fullTableNameSuffix.call(this) ?? ""}`;
  }
  return baseClass.call(this).tableName;
}

/** @internal */
function undecoratedTableName(modelName: string, pluralizes = true): string {
  const demodulized = modelName.split("::").pop() ?? modelName;
  const base = underscore(demodulized);
  return pluralizes ? pluralize(base) : base;
}

function containedTableNamePrefix(this: SchemaKlass): string {
  const parent = moduleParent(this) as typeof Base;
  if (!(typeof parent === "function" && parent.prototype instanceof ActiveRecord.Base)) return "";
  if (parent.isAbstractClass()) return "";
  const contained =
    (parent.pluralizeTableNames ?? true) ? singularize(parent.tableName!) : parent.tableName;
  return `${contained}_`;
}

/**
 * @internal
 * @noRailsEquivalent CONVERGEABLE activerecord-converge-schema-load-and-primary-key-convergeable-receipts
 */
export function buildPkWhere(this: SchemaKlass, idValue: unknown): string {
  const pk = this.primaryKey;
  const a = reflectionAdapter(this);
  if (Array.isArray(pk)) {
    if (!Array.isArray(idValue) || idValue.length !== pk.length) return "1=0";
    const conditions: string[] = [];
    for (let i = 0; i < pk.length; i++) {
      const v = idValue[i];
      if (v === undefined || v === null) return "1=0";
      conditions.push(`${a.quoteColumnName(pk[i])} = ${a.quote(v)}`);
    }
    return conditions.join(" AND ");
  }
  if (idValue === undefined || idValue === null) return "1=0";
  return `${a.quoteColumnName(pk)} = ${a.quote(idValue)}`;
}

/**
 * @internal
 * @noRailsEquivalent CONVERGEABLE activerecord-converge-schema-load-and-primary-key-convergeable-receipts
 */
export function buildPkWhereNode(
  this: SchemaKlass,
  idValue: unknown,
): Nodes.Node | Nodes.SqlLiteral {
  const table = this.arelTable;
  const pk = this.primaryKey;
  if (Array.isArray(pk)) {
    if (!Array.isArray(idValue) || idValue.length !== pk.length) return arelSql("1=0");
    const values = idValue;
    const conditions: InstanceType<typeof Nodes.Node>[] = [];
    for (let i = 0; i < pk.length; i++) {
      const attr = table.get(pk[i]);
      const v = values[i];
      if (v === undefined || v === null) return arelSql("1=0");
      conditions.push(attr.eq(v));
    }
    return new Nodes.And(conditions);
  }
  const attr = table.get(pk);
  if (idValue === undefined || idValue === null) return arelSql("1=0");
  return attr.eq(idValue);
}

/**
 * @internal
 * @noRailsEquivalent CONVERGEABLE activerecord-converge-schema-load-and-primary-key-convergeable-receipts
 */
export function buildWhereNodeFromConstraints(
  this: SchemaKlass,
  constraints: Record<string, unknown>,
): InstanceType<typeof Nodes.Node> {
  const table = this.arelTable;
  const conditions: InstanceType<typeof Nodes.Node>[] = [];
  for (const [col, value] of Object.entries(constraints)) {
    const attr = table.get(col);
    conditions.push(value === undefined || value === null ? attr.eq(null) : attr.eq(value));
  }
  if (conditions.length === 1) return conditions[0];
  return new Nodes.And(conditions);
}

export function columnNames(this: SchemaKlass): string[] {
  return (ownSchemaMemo(this, "_columnNames") ??
    (this._columnNames = Object.freeze(
      this.columns().map((c: { name: string }) => c.name),
    ))) as string[];
}

export function columnsHash(this: SchemaKlass): Record<string, Column> {
  if (ownSchemaMemo(this, "_columnsHash") == null) {
    loadSchema.call(this);
  }

  return ownSchemaMemo(this, "_columnsHash") ?? {};
}

export function contentColumns(this: SchemaKlass): any[] {
  return (
    ownSchemaMemo(this, "_contentColumns") ??
    (this._contentColumns = Object.freeze(
      columns
        .call(this)
        .filter(
          (c: { name: string }) =>
            !(
              kernelArray(this.primaryKey).includes(c.name) ||
              c.name === this.inheritanceColumn ||
              c.name.endsWith("_id") ||
              c.name.endsWith("_count")
            ),
        ),
    ) as any[])
  );
}

type SchemaKlass = SchemaHost & typeof Base;

export interface SchemaHost {
  isAbstractClass(): boolean;
  name: string;
  tableName: string | null;
  primaryKey: string | string[];
  /** @internal */
  _tableName: string | null;
  tableNamePrefix: string | null;
  tableNameSuffix: string | null;
  /** @internal */
  _sequenceName: string | null | Promise<string | null>;
  /** @internal */
  _explicitSequenceName?: boolean;
  _inheritanceColumn?: string | null;
  /** @internal */
  _abstractClass?: boolean;
  /** @internal */
  _ignoredColumns?: string[];
  /** @internal */
  _onlyColumns?: string[];
  /** @internal */
  _protectedEnvironments?: string[];
  /** @internal */
  _defaultAttributes(): AttributeSet;
  /** @internal */
  _columnsHash?: Record<string, Column>;
  /** @internal */
  _columns?: any[];
  /** @internal */
  __returningColumnsForInsert?: string[];
  /** @internal */
  _attributesBuilder?: any;
  /** @internal */
  _yamlEncoder?: YAMLEncoder;
  attributeTypes(): Record<string, any> | Hash<string, any>;
  /** @internal */
  _schemaLoaded?: boolean;
  loadSchemaBang(): void;
  /** @internal */
  _columnNames?: readonly string[];
  /** @internal */
  _contentColumns?: any[];
  /** @internal */
  _columnDefaults?: Readonly<Record<string, unknown>>;
  /** @internal */
  _symbolColumnToStringNameHash?: Hash<string, string>;
  connection: any;
  prototype: object;
  superclass?: SchemaHost;
  hookAttributeType?(name: string, type: ValueType): ValueType;
  /** @internal */
  reloadSchemaFromCache(recursive?: boolean): void;
}

export function deriveJoinTableName(firstTable: string | null, secondTable: string | null): string {
  const joined = [firstTable ?? "", secondTable ?? ""].sort().join("\0");
  const deduped = joined.replace(/^(.*[_.])(.+)\0\1(.+)/, "$1$2_$3");
  return deduped.replaceAll("\0", "_");
}

export function quotedTableName(this: SchemaKlass): string {
  return this.adapterClass().quoteTableName(this.tableName);
}

export function resetTableName(this: SchemaKlass): string | null {
  const superclass = rbClassSuperclass(this) as typeof Base;
  setTableName.call(
    this,
    this === ActiveRecord.Base
      ? null
      : this.isAbstractClass()
        ? superclass.tableName
        : superclass.isAbstractClass()
          ? superclass.tableName || computeTableName.call(this)
          : computeTableName.call(this),
  );
  return this._tableName;
}

export function fullTableNamePrefix(this: SchemaKlass): string | null {
  return (
    (moduleParents(this).find((p) => rbObjRespondTo(p, "tableNamePrefix")) as
      | SchemaHost
      | undefined) ?? this
  ).tableNamePrefix;
}

export function fullTableNameSuffix(this: SchemaKlass): string | null {
  return (
    (moduleParents(this).find((p) => rbObjRespondTo(p, "tableNameSuffix")) as
      | SchemaHost
      | undefined) ?? this
  ).tableNameSuffix;
}

export function realInheritanceColumn(this: SchemaKlass, value: string | null): void {
  this._inheritanceColumn = value;
}

export const _inheritanceColumn = realInheritanceColumn;

/** @inventedArm databaseVersion — PERMANENT */
export async function _returningColumnsForInsert(
  this: SchemaKlass,
  connection: {
    readonly databaseVersion: unknown;
    isReturnValueAfterInsert(column: { name: string }): boolean;
  },
): Promise<string[]> {
  const memo = ownSchemaMemo(this, "__returningColumnsForInsert");
  if (memo) return memo;

  await connection.databaseVersion;
  const autoPopulatedColumns: string[] = [];
  for (const c of columns.call(this) as { name: string }[]) {
    if (connection.isReturnValueAfterInsert(c)) autoPopulatedColumns.push(c.name);
  }

  return (this.__returningColumnsForInsert =
    autoPopulatedColumns.length === 0 ? kernelArray(this.primaryKey) : autoPopulatedColumns);
}

/** @inventedArm if — PERMANENT */
export function resetSequenceName(this: SchemaKlass): Promise<string | null> {
  this._explicitSequenceName = false;
  const sequenceName = this.withConnection((c) =>
    (
      c as unknown as {
        defaultSequenceName(
          tableName: string | null,
          primaryKey: string | string[],
        ): Promise<string | null> | string | null;
      }
    ).defaultSequenceName(this.tableName, this.primaryKey),
  );
  sequenceName.then(
    (value) => {
      if (this._sequenceName === sequenceName) this._sequenceName = value;
    },
    () => {
      if (this._sequenceName === sequenceName) this._sequenceName = null;
    },
  );
  return (this._sequenceName = sequenceName);
}

export function isPrefetchPrimaryKey(this: SchemaKlass): boolean {
  return false;
}

export function nextSequenceValue(this: SchemaKlass): number | null {
  return null;
}

export function attributesBuilder(this: SchemaKlass): AttributeSetBuilder {
  return (
    ownSchemaMemo(this, "_attributesBuilder") ??
    (this._attributesBuilder = (() => {
      const defaults = this._defaultAttributes().except(
        ...columnNames.call(this).filter((name) => name !== this.primaryKey),
      );
      return new AttributeSetBuilder(this.attributeTypes(), defaults);
    })())
  );
}

export function columns(this: SchemaKlass): any[] {
  return (
    ownSchemaMemo(this, "_columns") ??
    (this._columns = Object.freeze(Object.values(columnsHash.call(this))) as any[])
  );
}

export function yamlEncoder(this: SchemaKlass): YAMLEncoder {
  return (
    ownSchemaMemo(this, "_yamlEncoder") ??
    (this._yamlEncoder = new YAMLEncoder(this.attributeTypes()))
  );
}

export function columnForAttribute(this: SchemaKlass, name: string): any {
  name = rbObjAsString(name);
  return fetch(
    this.columnsHash(),
    name,
    rbBlock(() => new NullColumn(name)),
  );
}

export function columnDefaults(this: SchemaKlass): Record<string, unknown> {
  loadSchema.call(this);
  return (
    ownSchemaMemo(this, "_columnDefaults") ??
    (this._columnDefaults = Object.freeze(this._defaultAttributes().deepDup().toHash()))
  );
}

export function symbolColumnToString(this: SchemaKlass, nameSymbol: string): string | null {
  const symbolColumnToStringNameHash =
    ownSchemaMemo(this, "_symbolColumnToStringNameHash") ??
    (this._symbolColumnToStringNameHash = indexBy(columnNames.call(this), (name) => name));
  return hashAref(symbolColumnToStringNameHash, nameSymbol) as string | null;
}

function clearAdapterDataSourceCache(host: SchemaKlass): void {
  type Cache = {
    clearDataSourceCacheBang?: (connection: unknown, name: string) => void;
  };
  type Reflection = {
    loadedCache: Cache | null;
  };
  let schemaReflection: Reflection | undefined;
  let table: string | null | undefined;
  try {
    table = host.tableName;
    const pool = (
      host as unknown as {
        connectionPool?: () => { poolConfig?: { schemaReflection: Reflection } };
      }
    ).connectionPool?.();
    schemaReflection = pool?.poolConfig?.schemaReflection;
  } catch {
    return;
  }
  if (!table) return;
  const cache = schemaReflection?.loadedCache;
  if (typeof cache?.clearDataSourceCacheBang === "function") {
    cache.clearDataSourceCacheBang(null, table);
  }
}

let _inSetTableName = false;

async function rewarmDataSourceCache(host: SchemaKlass): Promise<void> {
  let cache: { columns?: (t: string) => Promise<unknown> } | null | undefined;
  try {
    const pool = host.connectionPool();
    if (pool.schemaReflection.loadedCache == null) return;
    cache = pool.schemaCache;
  } catch {
    return;
  }
  const table = host.tableName;
  if (!table || typeof cache?.columns !== "function") return;
  await cache.columns(table).catch(() => null);
}

/**
 * @inventedArm try — PERMANENT
 * @inventedArm rescue — PERMANENT
 * @inventedArm rewarmDataSourceCache — PERMANENT
 * @inventedArm if — PERMANENT
 */
export async function resetColumnInformation(this: SchemaKlass): Promise<void> {
  let connection: { clearCacheBang?: () => unknown } | null | undefined;
  try {
    connection = this.connectionPool().activeConnection;
  } catch {}
  const rewarm = !_inSetTableName;
  const cleared = connection?.clearCacheBang?.();
  for (const klass of [this, ...this.descendants]) {
    klass.undefineAttributeMethods();
  }
  clearAdapterDataSourceCache(this);

  this.reloadSchemaFromCache();
  this.initializeFindByCache();
  await cleared;
  if (rewarm) await rewarmDataSourceCache(this);
}

/** @internal */
export function reloadSchemaFromCache(this: SchemaKlass, recursive = true): void {
  this.__returningColumnsForInsert = undefined;
  (this as { _arelTable?: unknown })._arelTable = undefined;
  this._columnNames = undefined;
  this._symbolColumnToStringNameHash = undefined;
  this._contentColumns = undefined;
  this._columnDefaults = undefined;
  this._attributesBuilder = undefined;
  this._columns = undefined;
  this._columnsHash = undefined;
  this._schemaLoaded = false;
  (this as SchemaHost & { _schemaLoadPromise?: Promise<void> })._schemaLoadPromise = undefined;
  (this as SchemaHost & { _attributeNames?: unknown })._attributeNames = undefined;
  this._yamlEncoder = undefined;
  if (recursive) {
    for (const sub of (this as { subclasses?: SchemaHost[] }).subclasses ?? []) {
      sub.reloadSchemaFromCache();
    }
  }
}

export function loadSchema(this: SchemaKlass): void {
  if (ownSchemaMemo(this, "_schemaLoaded")) return;
  try {
    this.loadSchemaBang();
  } catch (error) {
    this.reloadSchemaFromCache();
    throw error;
  }
  if (!ownSchemaMemo(this, "_schemaLoaded")) {
    this._columnsHash = undefined;
  }
}

export function loadSchemaBang(this: SchemaKlass): void {
  if (!this.tableName) {
    throw new TableNotSpecified(
      `${this.name} has no table configured. Set one with ${this.name}.table_name=`,
    );
  }

  const reflected = loadSchemaFromCacheSync(this);
  if (reflected) {
    this._schemaLoaded = true;
    this._defaultAttributes();
    return;
  }

  this._columnsHash = {};
}

function applyColumnsHash(host: SchemaHost, hash: Record<string, Column>): void {
  const onlyColumns = host._onlyColumns ?? [];
  const ignoredColumns = host._ignoredColumns ?? [];
  let filteredHash: Record<string, Column> = hash;
  if (onlyColumns.length > 0) {
    filteredHash = {};
    for (const name of onlyColumns) {
      if (Object.hasOwn(hash, name)) filteredHash[name] = hash[name];
    }
  } else if (ignoredColumns.length > 0) {
    filteredHash = {};
    for (const [name, column] of Object.entries(hash)) {
      if (ignoredColumns.includes(name)) continue;
      filteredHash[name] = column;
    }
  }

  type CacheBag = {
    _attributesBuilder?: unknown;
    _yamlEncoder?: unknown;
    _cachedDefaultAttributes?: unknown;
    _attributeTypes?: unknown;
    _columnsHash?: unknown;
    _columns?: unknown;
    _columnNames?: unknown;
    _contentColumns?: unknown;
    _columnDefaults?: unknown;
    _symbolColumnToStringNameHash?: unknown;
    _attributeNames?: unknown;
  };
  const bag = host as CacheBag;
  bag._attributesBuilder = undefined;
  bag._yamlEncoder = undefined;
  bag._cachedDefaultAttributes = null;
  bag._attributeTypes = null;
  bag._columns = undefined;
  bag._columnNames = undefined;
  bag._contentColumns = undefined;
  bag._columnDefaults = undefined;
  bag._symbolColumnToStringNameHash = undefined;
  bag._attributeNames = undefined;
  host._columnsHash = filteredHash;

  const methodHost = host as unknown as {
    _attributeMethodsGenerated?: boolean;
  };
  methodHost._attributeMethodsGenerated = false;
}

/**
 * @internal
 * @noRailsEquivalent CONVERGEABLE activerecord-converge-schema-load-and-primary-key-convergeable-receipts
 */
export async function loadSchemaFromAdapter(this: SchemaKlass): Promise<void> {
  if (this.isAbstractClass()) return;
  const pool = this.connectionPool();
  const startingAdapter: SchemaHost["connection"] | undefined = pool.activeConnection ?? undefined;
  if (!startingAdapter) {
    return await pool.withConnection(async (connection: SchemaHost["connection"]) => {
      if (connection.typeMap === null) await connection.verifyBang();
      return loadSchemaFromAdapter.call(this);
    });
  }
  const adapterOwner = this;
  const cache = startingAdapter.schemaCache;
  if (!cache) return;
  const table = this.tableName;

  const exists = await cache.dataSourceExists(table);
  if (exists === false) return;

  await cache.columnsHash(table);

  await cache.primaryKeys(table);

  if (startingAdapter.typeMap === null) await startingAdapter.verifyBang();

  let currentAdapter: SchemaHost["connection"] | undefined;
  try {
    currentAdapter = reflectionAdapter(adapterOwner);
  } catch {
    currentAdapter = undefined;
  }
  if (currentAdapter !== startingAdapter) return;

  if (!Object.hasOwn(this, "_primaryKey")) {
    this.resetPrimaryKey();
  }
  loadSchema.call(this);
}

function loadSchemaFromCacheSync(host: SchemaKlass): boolean {
  let pool: ReturnType<typeof Base.connectionPool>;
  try {
    pool = host.connectionPool();
  } catch {
    return false;
  }
  const schemaCache = pool.schemaCache;
  const table = host.tableName;
  if (table == null) return false;
  const columnsHash = schemaCache?.getCachedColumnsHash(table);
  if (!columnsHash) return false;
  applyColumnsHash(host, columnsHash);
  return true;
}

/** @inventedArm if — PERMANENT */
export function tableName(this: SchemaKlass): string | null {
  if (!Object.hasOwn(this, "_tableName")) {
    if (isClassPathPending(this)) return computeTableName.call(this);
    resetTableName.call(this);
  }
  return this._tableName;
}

/** @inventedArm try — PERMANENT */
export function setTableName(this: SchemaKlass, value: string | null): void {
  value = value == null ? null : String(value);

  if (Object.hasOwn(this, "_tableName")) {
    if (value === this._tableName) return;
    if (isConnected.call(this)) {
      _inSetTableName = true;
      try {
        new Thread(() => resetColumnInformation.call(this));
      } finally {
        _inSetTableName = false;
      }
    }
  }

  this._tableName = value;
  (this as { _arelTable?: unknown })._arelTable = null;
  if (!ownSchemaMemo(this, "_explicitSequenceName")) this._sequenceName = null;
  (this as { _predicateBuilder?: unknown })._predicateBuilder = null;
}

export function protectedEnvironments(this: SchemaKlass, value?: string[]): string[] {
  if (value !== undefined) this._protectedEnvironments = value.map(String);
  return this._protectedEnvironments ?? ["production"];
}

export function inheritanceColumn(this: SchemaKlass, value?: string | null): string | null {
  if (value !== undefined) this._inheritanceColumn = value;
  if (this._inheritanceColumn === null) return null;
  return this._inheritanceColumn ?? "type";
}

export async function sequenceName(this: SchemaKlass): Promise<string | null> {
  if (isBaseClass(this)) {
    return ownSchemaMemo(this, "_sequenceName") ?? resetSequenceName.call(this);
  } else {
    return (
      ownSchemaMemo(this, "_sequenceName") ??
      ((this._sequenceName = null), baseClass.call(this).sequenceName)
    );
  }
}

export function setSequenceName(this: SchemaKlass, value: string | null): void {
  this._sequenceName = rbObjAsString(value);
  this._explicitSequenceName = true;
}

export function ignoredColumns(this: SchemaKlass): string[] {
  return this._ignoredColumns ?? [];
}

export function onlyColumns(this: SchemaKlass): string[] {
  return this._onlyColumns ?? [];
}

export function setIgnoredColumns(this: SchemaKlass, columns: string[]): void {
  checkModelColumns(Object.hasOwn(this, "_onlyColumns") && (this._onlyColumns ?? []).length > 0);
  this.reloadSchemaFromCache();
  this._ignoredColumns = Object.freeze(columns.map(String)) as string[];
}

export function setOnlyColumns(this: SchemaKlass, columns: string[]): void {
  checkModelColumns(
    Object.hasOwn(this, "_ignoredColumns") && (this._ignoredColumns ?? []).length > 0,
  );
  this.reloadSchemaFromCache();
  this._onlyColumns = Object.freeze(columns.map(String)) as string[];
}

/** @internal */
function checkModelColumns(columnsPresent: boolean): void {
  if (columnsPresent) {
    throw new ArgumentError(
      "You can not use both only_columns and ignored_columns in the same model.",
    );
  }
}

/**
 * @internal
 * @noRailsEquivalent CONVERGEABLE activerecord-converge-schema-load-and-primary-key-convergeable-receipts
 */
export function cachedTableExists(this: SchemaKlass): boolean | undefined {
  let pool: ReturnType<typeof Base.connectionPool>;
  try {
    pool = this.connectionPool();
  } catch {
    return undefined;
  }
  return pool.schemaCache?.getCachedDataSourceExists(this.tableName as string);
}

export async function tableExists(this: SchemaKlass): Promise<boolean> {
  return (await this.connectionPool().schemaCache.dataSourceExists(this.tableName!)) ?? false;
}

export interface ModelSchema {
  primaryKeyPrefixType: string | null | undefined;
  tableNamePrefix: string | null;
  tableNameSuffix: string | null;
  pluralizeTableNames: boolean;
}

export const ModelSchema = {
  [included](base: object): void {
    classAttribute.call(base, "primaryKeyPrefixType", { instanceWriter: false });
    classAttribute.call(base, "tableNamePrefix", { instanceWriter: false, default: "" });
    classAttribute.call(base, "tableNameSuffix", { instanceWriter: false, default: "" });
    classAttribute.call(base, "schemaMigrationsTableName", {
      instanceAccessor: false,
      default: "schema_migrations",
    });
    classAttribute.call(base, "internalMetadataTableName", {
      instanceAccessor: false,
      default: "ar_internal_metadata",
    });
    classAttribute.call(base, "pluralizeTableNames", { instanceWriter: false, default: true });
    classAttribute.call(base, "implicitOrderColumn", { instanceAccessor: false });
    classAttribute.call(base, "immutableStringsByDefault", { instanceAccessor: false });

    delegate.call(
      (base as { prototype: object }).prototype,
      "typeForAttribute",
      "columnForAttribute",
      {
        to: "class",
      },
    );
  },
};

export const ClassMethods = {
  columnNames,
  columnsHash,
  contentColumns,
  quotedTableName,
  resetTableName,
  fullTableNamePrefix,
  fullTableNameSuffix,
  resetSequenceName,
  isPrefetchPrimaryKey,
  nextSequenceValue,
  attributesBuilder,
  columns,
  yamlEncoder,
  columnForAttribute,
  symbolColumnToString,
  resetColumnInformation,
  _returningColumnsForInsert,
  loadSchemaBang,
  loadSchemaFromAdapter,
};

/** @internal */
function initializeLoadSchemaMonitor(this: SchemaKlass): void {}

/** @internal */
export function isSchemaLoaded(this: SchemaKlass): boolean {
  return ownSchemaMemo(this, "_schemaLoaded") ?? false;
}

/** @internal */
export function typeForColumn(this: SchemaKlass, connection: any, column: any): any {
  let type = connection.lookupCastTypeFromColumn(column);

  const immutableStringsByDefault = this.immutableStringsByDefault;
  if (
    immutableStringsByDefault != null &&
    immutableStringsByDefault !== false &&
    rbObjRespondTo(type, "toImmutableString")
  ) {
    type = type.toImmutableString();
  }

  return type;
}

ActiveRecord.ModelSchema = ModelSchemaModule;
