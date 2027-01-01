import { Base, type ForeignKeyDefinition } from "@blazetrails/activerecord";
import { deriveJoinTableName } from "@blazetrails/activerecord/model-schema.js";
import {
  camelize,
  classify,
  pluralize,
  singularize,
  tableize,
  underscore,
} from "@blazetrails/activesupport";

export interface IntrospectedIndex {
  columns: string[];
  unique: boolean;
  where?: string;
}

export interface IntrospectedTable {
  name: string;
  primaryKey: string | string[] | null;
  foreignKeys: ForeignKeyDefinition[];
  columns: { name: string; type: string; null: boolean }[];
  indexes: IntrospectedIndex[];
  adapterDefaultId?: boolean;
}

export interface GenerateModelsOptions {
  sourceHint?: string;
  stripPrefix?: string;
  stripSuffix?: string;
  infer?: boolean;
  noHeader?: boolean;
}

type PlanOptions = Omit<GenerateModelsOptions, "sourceHint" | "noHeader">;

export interface GeneratedModel {
  className: string;
  source: string;
}

type AssocKind = "belongsTo" | "hasOne" | "hasMany" | "hasAndBelongsToMany";
type AssocOpts = Record<string, string | boolean>;

interface PendingAssoc {
  kind: AssocKind;
  name: string;
  opts: AssocOpts;
  inferred?: boolean;
}

interface JoinSide {
  column: string;
  cls: PlannedClass;
  inferred: boolean;
}

interface PlannedClass {
  name: string;
  tableName: string;
  primaryKey: string | string[] | null;
  associations: PendingAssoc[];
  leadingComments: string[];
}

interface PlannedBelongsTo {
  fromCls: PlannedClass;
  toCls: PlannedClass;
  column: string;
  unique: boolean;
  belongsToName: string;
  opts: AssocOpts;
  inferred: boolean;
}

export function unqualify(tableName: string): string {
  const parts: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < tableName.length; i++) {
    const ch = tableName[i];
    if (ch === '"') {
      current += ch;
      if (inQuotes && tableName[i + 1] === '"') {
        current += tableName[i + 1];
        i++;
        continue;
      }
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === "." && !inQuotes) {
      parts.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  parts.push(current);
  return unquoteIdentifier(parts[parts.length - 1]);
}

function unquoteIdentifier(id: string): string {
  if (id.length >= 2 && id[0] === '"' && id[id.length - 1] === '"') {
    return id.slice(1, -1).replaceAll('""', '"');
  }
  return id;
}

const KINDS: readonly AssocKind[] = ["belongsTo", "hasOne", "hasMany", "hasAndBelongsToMany"];
const POLYMORPHIC_TYPE = /^(?:string|text|citext|enum)\b/;
const INFERRED = " // inferred from the column name";

const IMPORTS = `import { Base } from "@blazetrails/activerecord";\n\n`;

function isUniqueColumn(table: IntrospectedTable, column: string): boolean {
  const [primaryKey, ...restOfKey] = [table.primaryKey].flat();
  if (restOfKey.length === 0 && primaryKey === column) return true;
  return table.indexes.some(
    ({ columns, unique, where }) =>
      unique && where === undefined && columns.length === 1 && columns[0] === column,
  );
}

function isTaken(name: string, { columns }: IntrospectedTable, cls: PlannedClass): boolean {
  return (
    Base.isDangerousAttributeMethod(name) ||
    columns.some((c) => camelize(c.name, false) === name) ||
    cls.associations.some((a) => a.name === name)
  );
}

function freeName(
  name: string,
  roleName: string,
  table: IntrospectedTable,
  cls: PlannedClass,
): string {
  let free = camelize(name, false);
  if (!isTaken(free, table, cls)) return free;
  free = camelize(roleName, false);
  for (let suffix = 2; isTaken(free, table, cls); suffix += 1) {
    free = camelize(`${roleName}_${suffix}`, false);
  }
  return free;
}

function planModels(
  tables: IntrospectedTable[],
  opts: PlanOptions,
): { models: GeneratedModel[]; notes: string[] } {
  const { stripPrefix, stripSuffix, infer = false } = opts;

  const builtinIgnore = new Set([
    `${Base.tableNamePrefix}${Base.schemaMigrationsTableName}${Base.tableNameSuffix}`,
    `${Base.tableNamePrefix}${Base.internalMetadataTableName}${Base.tableNameSuffix}`,
  ]);
  const hasNoPk = (pk: string | string[] | null): boolean =>
    pk === null || (Array.isArray(pk) && pk.length === 0);
  const withoutKey: IntrospectedTable[] = [];
  const kept: IntrospectedTable[] = [];
  for (const t of tables) {
    if (builtinIgnore.has(t.name)) continue;
    if (hasNoPk(t.primaryKey)) {
      withoutKey.push(t);
      continue;
    }
    kept.push(t);
  }

  const withoutKeyNames = new Set(withoutKey.map((t) => t.name));
  kept.sort((a, b) => a.name.localeCompare(b.name));

  const strip = (name: string): string => {
    let n = name;
    if (stripPrefix && n.startsWith(stripPrefix)) n = n.slice(stripPrefix.length);
    if (stripSuffix && n.endsWith(stripSuffix)) n = n.slice(0, -stripSuffix.length);
    return n;
  };

  const classNameForTable = (tableName: string): string => classify(strip(tableName));
  const classes = new Map<string, PlannedClass>();
  const nameToTable = new Map<string, string>();
  for (const t of kept) {
    const className = classNameForTable(t.name);
    const existing = nameToTable.get(className);
    if (existing !== undefined) {
      const [a, b] = [existing, t.name].sort();
      throw new Error(
        `class name collision: tables "${a}" and "${b}" both classify to \`${className}\`.`,
      );
    }
    nameToTable.set(className, t.name);
    classes.set(t.name, {
      name: className,
      tableName: t.name,
      primaryKey: t.primaryKey,
      associations: [],
      leadingComments: [],
    });
  }

  const belongsTos: PlannedBelongsTo[] = [];
  const withoutAssociation: Array<{ fromTable: string; fk: ForeignKeyDefinition; reason: string }> =
    [];

  const keyOf = (cls: PlannedClass): string | undefined => {
    const [primaryKey, ...restOfKey] = [cls.primaryKey].flat();
    return restOfKey.length === 0 ? (primaryKey ?? undefined) : undefined;
  };
  const classForColumn = (column: string): PlannedClass | undefined => {
    if (!column.endsWith("_id")) return undefined;
    const role = column.slice(0, -3);
    return (
      classes.get(pluralize(role)) ??
      [...classes.values()].find(({ name }) => underscore(name) === role)
    );
  };
  const isPolymorphicId = (t: IntrospectedTable, column: string): boolean =>
    t.columns.some(
      ({ name, type }) => name === `${column.slice(0, -3)}_type` && POLYMORPHIC_TYPE.test(type),
    );
  const tableOf = (cls: PlannedClass): IntrospectedTable =>
    kept.find((t) => t.name === cls.tableName)!;
  const defaultIdReferences = [...kept, ...withoutKey].flatMap((t) =>
    t.columns
      .filter(({ name }) => {
        if (t.adapterDefaultId && name === t.primaryKey) return false;
        const cls = classForColumn(name);
        return cls && tableOf(cls).adapterDefaultId && !isPolymorphicId(t, name);
      })
      .map(({ type }) => type),
  );
  const defaultIdType =
    defaultIdReferences.includes("integer") && !defaultIdReferences.includes("bigint")
      ? "integer"
      : "bigint";
  const inferredClass = ({
    name,
    type,
  }: IntrospectedTable["columns"][number]): PlannedClass | undefined => {
    const cls = classForColumn(name);
    if (!cls) return undefined;
    const { adapterDefaultId, columns } = tableOf(cls);
    const key = columns.find((c) => c.name === keyOf(cls));
    return key && type === (adapterDefaultId ? defaultIdType : key.type) ? cls : undefined;
  };
  const joinSide = (
    t: IntrospectedTable,
    columnDefinition: IntrospectedTable["columns"][number],
  ): JoinSide | undefined => {
    const column = columnDefinition.name;
    const fks = t.foreignKeys.filter((fk) => [fk.column].flat().includes(column));
    if (fks.length > 0) {
      const [fk] = fks;
      const cls = classes.get(unqualify(fk.toTable));
      if (fks.length > 1 || fk.column !== column || !cls) return undefined;
      return keyOf(cls) === fk.primaryKey ? { column, cls, inferred: false } : undefined;
    }
    const cls = inferredClass(columnDefinition);
    return cls ? { column, cls, inferred: true } : undefined;
  };
  const isInferred = ({ left, right }: { left: JoinSide; right: JoinSide }): boolean =>
    left.inferred || right.inferred;
  const joinTables: Array<{ name: string; left: JoinSide; right: JoinSide }> = [];
  const skipped: IntrospectedTable[] = [];
  let inferableColumns = 0;
  for (const t of withoutKey) {
    const sides = t.columns.map((column) => joinSide(t, column));
    const [left, right] = sides;
    const isJoinTable = sides.length === 2 && left && right;
    if (isJoinTable) inferableColumns += Number(left.inferred) + Number(right.inferred);
    if (isJoinTable && (infer || !isInferred({ left, right }))) {
      joinTables.push({ name: t.name, left, right });
    } else {
      skipped.push(t);
    }
  }
  joinTables.sort(
    (a, b) => Number(isInferred(a)) - Number(isInferred(b)) || a.name.localeCompare(b.name),
  );

  for (const t of skipped) {
    for (const fk of t.foreignKeys) {
      withoutAssociation.push({ fromTable: t.name, fk, reason: `${t.name} is skipped` });
    }
  }

  const planBelongsTo = (
    t: IntrospectedTable,
    toCls: PlannedClass,
    column: string,
    primaryKey: string,
    inferred = false,
  ): PlannedBelongsTo => {
    const fromCls = classes.get(t.name)!;
    const targetName = underscore(singularize(toCls.tableName));
    const isIdColumn = column.endsWith("_id") && column !== "_id";
    const roleBase = isIdColumn ? column.slice(0, -3) : underscore(column);

    const roleName = `${roleBase}_${roleBase === targetName ? "record" : targetName}`;
    const belongsToName = freeName(isIdColumn ? roleBase : targetName, roleName, t, fromCls);

    const opts: AssocOpts = {};
    if (column !== `${underscore(belongsToName)}_id`) opts.foreignKey = column;
    if (toCls.name !== camelize(belongsToName)) opts.className = toCls.name;
    if (primaryKey !== keyOf(toCls)) opts.primaryKey = primaryKey;
    if (t.columns.find((c) => c.name === column)?.null) opts.optional = true;

    fromCls.associations.push({ kind: "belongsTo", name: belongsToName, opts, inferred });
    const unique = isUniqueColumn(t, column);
    return { fromCls, toCls, column, unique, belongsToName, opts, inferred };
  };

  for (const t of kept) {
    const fromCls = classes.get(t.name);
    if (!fromCls) continue;
    const colKey = (c: string | string[]): string => (Array.isArray(c) ? c.join(",") : c);
    const fks = [...t.foreignKeys].sort((a, b) => colKey(a.column).localeCompare(colKey(b.column)));
    for (const fk of fks) {
      const toTableUnqual = unqualify(fk.toTable);
      if (Array.isArray(fk.column) || fk.column.includes(",")) {
        const colStr = Array.isArray(fk.column) ? fk.column.join(",") : fk.column;
        const pkStr = Array.isArray(fk.primaryKey) ? fk.primaryKey.join(",") : fk.primaryKey;
        fromCls.leadingComments.push(
          `// TODO composite FK ${fk.name}: ${colStr} -> ${fk.toTable}.${pkStr}`,
        );
        withoutAssociation.push({ fromTable: t.name, fk, reason: "composite foreign key" });
        continue;
      }
      const toCls = classes.get(toTableUnqual);
      if (!toCls) {
        withoutAssociation.push({
          fromTable: t.name,
          fk,
          reason: withoutKeyNames.has(toTableUnqual)
            ? `${toTableUnqual} is skipped`
            : `${toTableUnqual} is not one of the dumped tables`,
        });
        continue;
      }

      belongsTos.push(planBelongsTo(t, toCls, fk.column, String(fk.primaryKey)));
    }
  }

  const planInverse = ({
    fromCls,
    toCls,
    column,
    unique,
    belongsToName,
    opts,
    inferred,
  }: PlannedBelongsTo): void => {
    const toTable = tableOf(toCls);
    const inverseBaseName = unique ? underscore(fromCls.name) : pluralize(underscore(fromCls.name));
    const roleName = `${underscore(belongsToName)}_${inverseBaseName}`;

    const inverseName = freeName(inverseBaseName, roleName, toTable, toCls);

    const inverseOpts: AssocOpts = {};
    if (column !== `${underscore(toCls.name)}_id`) inverseOpts.foreignKey = column;
    const conventionalClassName = camelize(unique ? inverseName : singularize(inverseName));
    if (fromCls.name !== conventionalClassName) inverseOpts.className = fromCls.name;
    if (opts.primaryKey !== undefined) inverseOpts.primaryKey = opts.primaryKey;

    toCls.associations.push({
      kind: unique ? "hasOne" : "hasMany",
      name: inverseName,
      opts: inverseOpts,
      inferred,
    });
  };
  belongsTos.forEach(planInverse);

  for (const joinTable of joinTables) {
    const { name, left, right } = joinTable;
    const joinTableName = deriveJoinTableName(left.cls.tableName, right.cls.tableName);
    for (const [own, other] of [
      [left, right],
      [right, left],
    ]) {
      const ownTable = tableOf(own.cls);
      const role = other.column.endsWith("_id") ? other.column.slice(0, -3) : other.cls.name;
      const baseName = pluralize(underscore(role));
      const roleName = `${underscore(own.cls.name)}_${baseName}`;
      const associationName = freeName(baseName, roleName, ownTable, own.cls);

      const habtmOpts: AssocOpts = {};
      if (own.column !== `${underscore(own.cls.name)}_id`) habtmOpts.foreignKey = own.column;
      if (other.column !== `${underscore(other.cls.name)}_id`) {
        habtmOpts.associationForeignKey = other.column;
      }
      if (other.cls.name !== camelize(singularize(associationName))) {
        habtmOpts.className = other.cls.name;
      }
      if (name !== joinTableName) habtmOpts.joinTable = name;

      own.cls.associations.push({
        kind: "hasAndBelongsToMany",
        name: associationName,
        opts: habtmOpts,
        inferred: isInferred(joinTable),
      });
    }
  }

  const inferredBelongsTos: PlannedBelongsTo[] = [];
  for (const t of kept) {
    const cls = classes.get(t.name)!;
    for (const columnDefinition of t.columns) {
      const { name: column, null: optional } = columnDefinition;
      const role = column.slice(0, -3);
      if (role === "" || column !== `${role}_id`) continue;
      if (t.foreignKeys.some((fk) => String(fk.column).split(",").includes(column))) continue;
      if (!isPolymorphicId(t, column)) {
        const toCls = inferredClass(columnDefinition);
        if (!toCls || (toCls === cls && keyOf(cls) === column)) continue;
        inferableColumns += 1;
        if (infer) {
          inferredBelongsTos.push(planBelongsTo(t, toCls, column, String(keyOf(toCls)), true));
        }
        continue;
      }
      inferableColumns += 1;
      if (!infer) continue;
      const name = freeName(role, `${role}_record`, t, cls);
      const belongsToOpts: AssocOpts = { polymorphic: true };
      if (column !== `${underscore(name)}_id`) {
        belongsToOpts.foreignKey = column;
        belongsToOpts.foreignType = `${role}_type`;
      }
      if (optional) belongsToOpts.optional = true;
      cls.associations.push({ kind: "belongsTo", name, opts: belongsToOpts, inferred: true });
    }
  }

  inferredBelongsTos.forEach(planInverse);

  const notes: string[] = [];
  const total = kept.length;
  const fkCount = [...kept, ...withoutKey].reduce((n, t) => n + t.foreignKeys.length, 0);
  const inferredFrom = new Set(joinTables.filter(isInferred).map(({ name }) => name));
  const inferredFkCount = withoutKey
    .filter((t) => inferredFrom.has(t.name))
    .reduce((n, t) => n + t.foreignKeys.length, 0);
  const usedFkCount = fkCount - withoutAssociation.length - inferredFkCount;
  const associations = [...classes.values()].flatMap((c) => c.associations);
  const inferredCount = associations.filter((a) => a.inferred).length;
  const assocCount = associations.length - inferredCount;
  const fkClause = usedFkCount === fkCount ? `${fkCount}` : `${usedFkCount} of ${fkCount}`;
  notes.push(
    `${total} model${total === 1 ? "" : "s"}, ${assocCount} association${assocCount === 1 ? "" : "s"} from ${fkClause} foreign key${fkCount === 1 ? "" : "s"}.`,
  );
  if (inferredCount > 0) {
    notes.push(
      `${inferredCount} more association${inferredCount === 1 ? "" : "s"} inferred from column names.`,
    );
  }
  if (!infer && inferableColumns > 0) {
    notes.push(
      `--infer would infer associations from ${inferableColumns} more column${inferableColumns === 1 ? "" : "s"}.`,
    );
  }
  for (const s of skipped) {
    notes.push(`SKIPPED ${s.name}: no primary key`);
  }
  withoutAssociation.sort((a, b) =>
    `${a.fromTable}.${a.fk.column}`.localeCompare(`${b.fromTable}.${b.fk.column}`),
  );
  for (const { fromTable, fk, reason } of withoutAssociation) {
    notes.push(`NO ASSOCIATION ${fromTable}.${fk.column} -> ${fk.toTable}: ${reason}`);
  }

  const emittedClasses = [...classes.values()].sort((a, b) => a.name.localeCompare(b.name));
  const models = emittedClasses.map((cls) => {
    const out: string[] = [];
    out.push(`export class ${cls.name} extends Base {`);
    const staticLines: string[] = [];

    if (tableize(cls.name) !== cls.tableName) {
      staticLines.push(`    this._tableName = ${JSON.stringify(cls.tableName)};`);
    }
    if (Array.isArray(cls.primaryKey) && cls.primaryKey.length > 1) {
      staticLines.push(`    this.primaryKey = ${JSON.stringify(cls.primaryKey)};`);
    } else if (typeof cls.primaryKey === "string" && cls.primaryKey !== "id") {
      staticLines.push(`    this.primaryKey = ${JSON.stringify(cls.primaryKey)};`);
    } else if (
      Array.isArray(cls.primaryKey) &&
      cls.primaryKey.length === 1 &&
      cls.primaryKey[0] !== "id"
    ) {
      staticLines.push(`    this.primaryKey = ${JSON.stringify(cls.primaryKey[0])};`);
    }

    for (const c of cls.leadingComments) {
      staticLines.push(`    ${c}`);
    }
    const ordered = [...cls.associations].sort(
      (a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.name.localeCompare(b.name),
    );
    for (const a of ordered) {
      staticLines.push(`    ${formatAssoc(a.kind, a.name, a.opts)}${a.inferred ? INFERRED : ""}`);
    }

    if (staticLines.length === 0) {
      out.push(`  static {}`);
    } else {
      out.push("  static {");
      out.push(...staticLines);
      out.push("  }");
    }
    out.push(`}`);
    return { className: cls.name, source: out.join("\n") + "\n" };
  });
  return { models, notes };
}

export function generateModels(
  tables: IntrospectedTable[],
  { noHeader, sourceHint, ...opts }: GenerateModelsOptions = {},
): string {
  const { models, notes } = planModels(tables, opts);
  const fromClause = sourceHint ? ` from ${sourceHint}` : "";
  const header = [
    `// GENERATED by trails-models-dump${fromClause}.`,
    "// Do not edit by hand — re-run trails-models-dump to regenerate.",
    "//",
    ...notes.map((note) => `// ${note}`),
    "",
    "",
  ];
  return (noHeader ? "" : header.join("\n")) + IMPORTS + models.map((m) => m.source).join("\n");
}

export function generateModelFiles(
  tables: IntrospectedTable[],
  opts: PlanOptions = {},
): { models: GeneratedModel[]; notes: string[] } {
  const { models, notes } = planModels(tables, opts);
  return { models: models.map((m) => ({ ...m, source: IMPORTS + m.source })), notes };
}

function formatAssoc(kind: AssocKind, name: string, opts: AssocOpts): string {
  const optKeys = Object.keys(opts).sort();
  if (optKeys.length === 0) return `this.${kind}(${JSON.stringify(name)});`;
  const optStr = optKeys.map((k) => `${k}: ${JSON.stringify(opts[k])}`).join(", ");
  return `this.${kind}(${JSON.stringify(name)}, { ${optStr} });`;
}
