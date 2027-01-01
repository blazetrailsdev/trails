import { Base, type ForeignKeyDefinition } from "@blazetrails/activerecord";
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
}

export interface GenerateModelsOptions {
  sourceHint?: string;
  stripPrefix?: string;
  stripSuffix?: string;
  noHeader?: boolean;
}

type PlanOptions = Omit<GenerateModelsOptions, "sourceHint" | "noHeader">;

export interface GeneratedModel {
  className: string;
  source: string;
}

type AssocKind = "belongsTo" | "hasOne" | "hasMany";
type AssocOpts = Record<string, string | boolean>;

interface PendingAssoc {
  kind: AssocKind;
  name: string;
  opts: AssocOpts;
}

interface PlannedClass {
  name: string;
  tableName: string;
  primaryKey: string | string[] | null;
  associations: PendingAssoc[];
  leadingComments: string[];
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

function planModels(
  tables: IntrospectedTable[],
  opts: PlanOptions,
): { models: GeneratedModel[]; notes: string[] } {
  const { stripPrefix, stripSuffix } = opts;

  const builtinIgnore = new Set([
    `${Base.tableNamePrefix}${Base.schemaMigrationsTableName}${Base.tableNameSuffix}`,
    `${Base.tableNamePrefix}${Base.internalMetadataTableName}${Base.tableNameSuffix}`,
  ]);
  const hasNoPk = (pk: string | string[] | null): boolean =>
    pk === null || (Array.isArray(pk) && pk.length === 0);
  const skipped: Array<IntrospectedTable & { reason: string }> = [];
  const kept: IntrospectedTable[] = [];
  for (const t of tables) {
    if (builtinIgnore.has(t.name)) continue;
    if (hasNoPk(t.primaryKey)) {
      skipped.push({ ...t, reason: "no primary key (likely a view)" });
      continue;
    }
    kept.push(t);
  }

  const skippedNames = new Set(skipped.map((s) => s.name));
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

  const belongsTos: Array<{
    fromCls: PlannedClass;
    toCls: PlannedClass;
    column: string;
    unique: boolean;
    belongsToName: string;
    opts: AssocOpts;
  }> = [];
  const withoutAssociation: Array<{ fromTable: string; fk: ForeignKeyDefinition; reason: string }> =
    [];

  for (const t of skipped) {
    for (const fk of t.foreignKeys) {
      withoutAssociation.push({ fromTable: t.name, fk, reason: `${t.name} is skipped` });
    }
  }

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
          reason: skippedNames.has(toTableUnqual)
            ? `${toTableUnqual} is skipped`
            : `${toTableUnqual} is not one of the dumped tables`,
        });
        continue;
      }

      const targetName = underscore(singularize(toTableUnqual));
      const isIdColumn = fk.column.endsWith("_id") && fk.column !== "_id";
      const roleBase = isIdColumn ? fk.column.slice(0, -3) : underscore(fk.column);

      let belongsToName = camelize(isIdColumn ? roleBase : targetName, false);
      if (isTaken(belongsToName, t, fromCls)) {
        const roleName = `${roleBase}_${roleBase === targetName ? "record" : targetName}`;
        belongsToName = camelize(roleName, false);
        let suffix = 2;
        while (isTaken(belongsToName, t, fromCls)) {
          belongsToName = camelize(`${roleName}_${suffix}`, false);
          suffix += 1;
        }
      }

      const expectedForeignKey = `${underscore(belongsToName)}_id`;
      const conventionalClassName = camelize(belongsToName);
      const belongsToOpts: AssocOpts = {};
      if (fk.column !== expectedForeignKey) belongsToOpts.foreignKey = fk.column;
      if (toCls.name !== conventionalClassName) belongsToOpts.className = toCls.name;
      const [targetKey, ...restOfKey] = [toCls.primaryKey].flat();
      if (restOfKey.length > 0 || fk.primaryKey !== targetKey) {
        belongsToOpts.primaryKey = String(fk.primaryKey);
      }
      if (t.columns.find((c) => c.name === fk.column)?.null) belongsToOpts.optional = true;

      fromCls.associations.push({ kind: "belongsTo", name: belongsToName, opts: belongsToOpts });
      belongsTos.push({
        fromCls,
        toCls,
        column: fk.column,
        unique: isUniqueColumn(t, fk.column),
        belongsToName,
        opts: belongsToOpts,
      });
    }
  }

  for (const { fromCls, toCls, column, unique, belongsToName, opts } of belongsTos) {
    const toTable = kept.find((t) => t.name === toCls.tableName)!;
    const inverseBaseName = unique ? underscore(fromCls.name) : pluralize(underscore(fromCls.name));
    const roleName = `${underscore(belongsToName)}_${inverseBaseName}`;

    let inverseName = camelize(inverseBaseName, false);
    if (isTaken(inverseName, toTable, toCls)) {
      inverseName = camelize(roleName, false);
      let suffix = 2;
      while (isTaken(inverseName, toTable, toCls)) {
        inverseName = camelize(`${roleName}_${suffix}`, false);
        suffix += 1;
      }
    }

    const inverseOpts: AssocOpts = {};
    if (column !== `${underscore(toCls.name)}_id`) inverseOpts.foreignKey = column;
    const conventionalClassName = camelize(unique ? inverseName : singularize(inverseName));
    if (fromCls.name !== conventionalClassName) inverseOpts.className = fromCls.name;
    if (opts.primaryKey !== undefined) inverseOpts.primaryKey = opts.primaryKey;

    toCls.associations.push({
      kind: unique ? "hasOne" : "hasMany",
      name: inverseName,
      opts: inverseOpts,
    });
  }

  const notes: string[] = [];
  const total = kept.length;
  const fkCount = [...kept, ...skipped].reduce((n, t) => n + t.foreignKeys.length, 0);
  const usedFkCount = fkCount - withoutAssociation.length;
  const assocCount = [...classes.values()].reduce((n, c) => n + c.associations.length, 0);
  const fkClause = usedFkCount === fkCount ? `${fkCount}` : `${usedFkCount} of ${fkCount}`;
  notes.push(
    `${total} model${total === 1 ? "" : "s"}, ${assocCount} association${assocCount === 1 ? "" : "s"} from ${fkClause} foreign key${fkCount === 1 ? "" : "s"}.`,
  );
  for (const s of skipped) {
    notes.push(`SKIPPED ${s.name}: ${s.reason}`);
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
    const belongsTo = cls.associations
      .filter((a) => a.kind === "belongsTo")
      .sort((a, b) => a.name.localeCompare(b.name));
    const hasOne = cls.associations
      .filter((a) => a.kind === "hasOne")
      .sort((a, b) => a.name.localeCompare(b.name));
    const hasMany = cls.associations
      .filter((a) => a.kind === "hasMany")
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const a of [...belongsTo, ...hasOne, ...hasMany]) {
      staticLines.push(`    ${formatAssoc(a.kind, a.name, a.opts)}`);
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
