import * as ts from "./ts-ast.js";
import { camelize, pluralize, singularize, tableize, underscore } from "@blazetrails/activesupport";
import { AR_BASE, isBaseType, resolveAssociationTarget, stripQuotes } from "./resolve-target.js";
import {
  SUPERCLASS,
  type ClassInfo,
  type RuntimeCall,
  type AssociationCall,
  type SecurePasswordCall,
  type SecureTokenCall,
  type DelegatedTypeCall,
  type NestedAttributesCall,
  type AttributeCall,
  type ScopeCall,
  type EnumCall,
  SCOPE_RELATION,
} from "./walker.js";
import type { ConstantTableRows } from "./constant-table.js";
import {
  applyColumnCalls,
  columnOf,
  isAssociationCall,
  type ColumnCall,
  type InheritedDeclarations,
  type SkippingAncestor,
} from "./inherited-declarations.js";
import {
  isInheritedConcern,
  membersOf,
  stringAttributes,
  type MacroMembers,
  type ModelMacros,
} from "./model-macros.js";
import { tsTypeFor, writerTsTypeFor } from "./type-registry.js";

const INDENT = "  ";

/** @noRailsEquivalent PERMANENT */
export const TS_IGNORE = "/** @ts-ignore */";

const AR_IMPORT = `import("@blazetrails/activerecord")`;
export type SchemaColumnValue =
  | string
  | {
      type: string;
      null?: boolean;
      arrayElementType?: string;
      primaryKey?: number;
    };

export interface SynthesizeOptions {
  schemaColumnsByTable?: Readonly<Record<string, Readonly<Record<string, SchemaColumnValue>>>>;
  classNameAliases?: ReadonlyMap<string, string>;
  attributesNullable?: boolean;
  associationTargets?: ReadonlyMap<string, string>;
  ancestors?: readonly ClassInfo[];
  inheritedDeclarations?: InheritedDeclarations;
  superNameOf?: ReadonlyMap<string, string>;
  superName?: string;
  tableNamePrefixes?: Readonly<Record<string, string>>;
  composedOfColumns?: ReadonlyMap<string, ReadonlySet<string>>;
  isKnownTarget?: (name: string, host: ClassInfo) => boolean;
  mergeAttributeInterface?: boolean;
  timeZoneAwareAttributes?: boolean;
  modelMacros?: ModelMacros;
  constantTable?: ConstantTableRows;
}

export interface SynthesizedDeclares {
  classLines: string[];
  retypesAttribute: boolean;
  interfaceLines: string[];
  relationScopeLines: string[];
  classMethodLines: string[];
  macros: {
    interfaces: {
      from: string;
      name: string;
      heritage: (type: string) => string;
      lines: (type: string) => string[];
    }[];
    imports: readonly string[];
  };
}

export function synthesizeDeclares(
  info: ClassInfo,
  opts: SynthesizeOptions = {},
): SynthesizedDeclares {
  const out: string[] = [];
  const interfaceLines: string[] = [];
  const relationScopeLines: string[] = [];
  const mergeAttributeInterface = opts.mergeAttributeInterface ?? true;
  const columnCalls = applyColumnCalls(opts.inheritedDeclarations?.columnCalls, info.calls);
  const superclasses = opts.inheritedDeclarations?.superclasses ?? [];
  const decorated = decorateAttributes(
    columnCalls,
    stringAttributes(info, superclasses, opts.modelMacros),
  );
  const inheritedBelongsTo = readInheritedBelongsTo(opts);
  const inheritedLines = (classes: readonly SkippingAncestor[]): Map<string, RenderedLine> =>
    renderInheritedAttributes(classes, inheritedBelongsTo.superclasses, opts);
  const { ancestors = [] } = opts.inheritedDeclarations ?? {};
  const inheritedTypes = inheritedAttributeTypes(inheritedLines(ancestors), opts);
  const inheritedKey = inheritedPrimaryKeyType(inheritedBelongsTo.superclasses, opts);
  if (inheritedKey !== undefined) inheritedTypes.set("id", inheritedKey);
  const ownAttributes = new Set(
    info.calls.filter((c) => c.kind === "attribute").map(({ name }) => name),
  );
  if (info.primaryKey !== undefined) ownAttributes.add("id");
  const writtenMembers = new Set(opts.inheritedDeclarations?.writtenMembers);
  const definedMembers = new Set(opts.inheritedDeclarations?.definedMembers);
  const isRetypedAs = (name: string, type: string): boolean => {
    const isWritten = writtenMembers.has(name) && !definedMembers.has(name);
    if (isWritten && !ownAttributes.has(name)) return false;
    const inherited = isWritten
      ? opts.inheritedDeclarations?.writtenMemberTypes?.get(name)
      : inheritedTypes.get(name);
    return inherited === undefined ? isWritten : !isNarrowed(type, inherited);
  };
  const isRetyped = ({ declaredName, attribute }: RenderedLine): boolean =>
    attribute?.attributeMethods === true && isRetypedAs(declaredName, attribute.readerType);
  let retypesAttribute = false;
  const attributeTypes = new Map<string, NonNullable<RenderedLine["attribute"]>>();
  const declaredNames = new Set(info.existingMembers);
  const declaredStaticNames = new Set(info.existingStaticMembers);
  const emit = (rendered: RenderedLine): void => {
    const l = decorated(rendered);
    (l.isStatic ? declaredStaticNames : declaredNames).add(l.declaredName);
    if (l.attribute) attributeTypes.set(l.declaredName, l.attribute);
    const retyped = isRetyped(l);
    if (retyped) retypesAttribute = true;
    const declare = (text: string): number =>
      out.push(...(retyped ? [INDENT + TS_IGNORE] : []), text);
    if (l.attribute?.attributeMethods && definedMembers.has(l.declaredName)) {
      declaredNames.delete(l.declaredName);
    } else if (mergeAttributeInterface && l.attribute) {
      interfaceLines.push(
        `${INDENT}get ${l.attribute.memberName}(): ${l.attribute.readerType};`,
        `${INDENT}set ${l.attribute.memberName}(value: ${l.attribute.writerType ?? "unknown"});`,
      );
    } else {
      declare(l.text);
    }
    if (!l.attribute?.attributeMethods) return;
    for (const [name, signature] of attributeMethodFamily(l.declaredName, l.attribute.readerType)) {
      if (info.existingMembers.has(name) || definedMembers.has(name)) continue;
      declaredNames.add(name);
      const member = renderDeclaredMemberName(name);
      if (mergeAttributeInterface) interfaceLines.push(`${INDENT}${member}${signature};`);
      else declare(`${INDENT}declare ${member}: ${signature.replace(/\): /, ") => ")};`);
    }
  };
  const relationScopes = new Set([...info.definedStaticMembers, ...info.declaredRelationScopes]);
  const generateRelationMethod = ({ declaredName, relationScope }: RenderedLine): void => {
    if (!relationScope || relationScopes.has(declaredName)) return;
    relationScopes.add(declaredName);
    relationScopeLines.push(relationScope);
  };
  const aliases = opts.classNameAliases;
  const targets = opts.associationTargets;
  const isKnownTarget = boundKnownTarget(info, opts);
  const conflictingSingulars = collectConflictingSingulars(info, opts);
  const conflictingCollections = collectConflictingCollections(info, opts);
  const synthesizedInstanceNames = new Set<string>();
  const added = new Map(
    info.calls
      .filter((call) => call.kind === "macro")
      .map((call) => [
        call as RuntimeCall,
        membersOf(
          call,
          info,
          superclasses,
          opts.modelMacros,
          opts.superName,
          opts.constantTable,
        ).filter((members) => !isInheritedConcern(call, members, superclasses)),
      ]),
  );
  const rendered = info.calls.map((call) => ({
    call,
    lines: renderCall(
      info,
      call,
      aliases,
      targets,
      opts.attributesNullable ?? false,
      isKnownTarget,
      (name) => createTimeZoneConversionAttribute(name, skippingClasses(info, opts), opts),
      (call) =>
        isRequiredForeignKey(info, call, opts.schemaColumnsByTable) ||
        staysRequired(info, call, inheritedBelongsTo, opts.schemaColumnsByTable),
      added.get(call),
    ),
  }));
  const writtenStaticNames = new Set([
    ...(opts.inheritedDeclarations?.writtenStatics ?? []),
    ...rendered.flatMap(({ call, lines }) =>
      call.kind === "macro" ? [] : lines.filter((l) => l.isStatic).map((l) => l.declaredName),
    ),
  ]);
  const definedScopes = new Map<string, RenderedLine>();
  for (const line of rendered.flatMap(({ lines }) => lines)) {
    if (!line.relationScope) continue;
    if (line.unlessDefined && definedScopes.has(line.declaredName)) continue;
    definedScopes.set(line.declaredName, line);
  }
  for (const { call, lines } of rendered) {
    if (
      (call.kind === "belongsTo" || call.kind === "hasOne") &&
      conflictingSingulars.has(call.name)
    ) {
      continue;
    }
    if (
      (call.kind === "hasMany" || call.kind === "hasAndBelongsToMany") &&
      conflictingCollections.has(call.name)
    ) {
      continue;
    }
    for (const line of lines) {
      if (line.unlessDefined && writtenStaticNames.has(line.declaredName)) {
        continue;
      }
      if (line.relationScope && definedScopes.get(line.declaredName) !== line) continue;
      generateRelationMethod(line);
      const emitted = line.isStatic ? declaredStaticNames : synthesizedInstanceNames;
      if (emitted.has(line.declaredName)) continue;
      if (!line.skipIfPresent || !memberPresent(info, line)) {
        emit(line);
        if (!line.isStatic) synthesizedInstanceNames.add(line.declaredName);
      }
    }
  }
  for (const line of renderInheritedBelongsTo(info, inheritedBelongsTo, opts)) {
    if (writtenMembers.has(line.declaredName) || memberPresent(info, line)) continue;
    if (synthesizedInstanceNames.has(line.declaredName)) continue;
    emit(line);
    synthesizedInstanceNames.add(line.declaredName);
  }
  const key = renderPrimaryKey(info, inheritedBelongsTo.superclasses, opts);
  const hasId = [synthesizedInstanceNames, info.existingMembers, definedMembers].some((names) =>
    names.has("id"),
  );
  if (key && !hasId) {
    declaredNames.add("id");
    const isRetypedKey = key.isOwn && isRetypedAs("id", key.type);
    if (isRetypedKey) retypesAttribute = true;
    if (mergeAttributeInterface && !key.column) interfaceLines.push(`${INDENT}id: ${key.type};`);
    else {
      if (isRetypedKey) out.push(INDENT + TS_IGNORE);
      out.push(`${INDENT}declare id: ${key.type};`);
    }
  }
  for (const line of renderSchemaColumnDeclares(
    info,
    synthesizedInstanceNames,
    opts,
    columnCalls,
  )) {
    emit(line);
  }
  const columns = Object.keys(opts.schemaColumnsByTable?.[tableNameFor(info)] ?? {}).sort();
  if (columns.length > 0) {
    const names = `readonly _schemaColumns?: ${literalUnion(columns)} | (string & {});`;
    if (mergeAttributeInterface) interfaceLines.push(`${INDENT}${names}`);
    else out.push(`${INDENT}declare ${names}`);
  }
  for (const [name, inherited] of inheritedLines(skippingClasses(info, opts))) {
    if (attributeTypes.has(name) || info.existingMembers.has(name)) continue;
    if (synthesizedInstanceNames.has(name)) continue;
    const { attribute } = decorated(inherited);
    const isChanged = attribute!.readerType !== inheritedTypes.get(name);
    if (isChanged && !writtenMembers.has(name)) emit(inherited);
    else attributeTypes.set(name, attribute!);
  }
  const pendingAliases = columnCalls.filter((c) => c.kind === "aliasAttribute");
  for (let progressed = true; progressed;) {
    progressed = false;
    for (const call of pendingAliases) {
      if (info.existingMembers.has(call.name) || synthesizedInstanceNames.has(call.name)) continue;
      const target = attributeTypes.get(call.target);
      const readerType = target?.readerType ?? info.existingMemberTypes.get(call.target);
      if (!readerType) continue;
      const memberName = renderDeclaredMemberName(call.name);
      const alias = {
        ...attributeLine(memberName, readerType, call.name),
        attribute: {
          memberName,
          readerType,
          writerType: target?.writerType,
          attributeMethods: true,
        },
      };
      const isOwn = (info.calls as readonly RuntimeCall[]).includes(call);
      if (isOwn || (declaredNames.has(call.target) && !writtenMembers.has(call.name))) emit(alias);
      else attributeTypes.set(call.name, alias.attribute);
      synthesizedInstanceNames.add(call.name);
      progressed = true;
    }
  }
  if (!info.existingMembers.has("constructor")) {
    const type = constructorType(info, retypesAttribute, opts.superName);
    if (retypesAttribute)
      out.push(INDENT + TS_IGNORE, `${INDENT}declare ["constructor"]: ${type};`);
    else if (mergeAttributeInterface) interfaceLines.push(`${INDENT}constructor: ${type};`);
    else out.push(`${INDENT}declare ["constructor"]: ${type};`);
  }
  if (retypesAttribute) {
    const superType = `InstanceType<typeof ${opts.superName ?? AR_BASE}>`;
    const above = `(${superType} extends { _retypes: infer __R } ? __R : unknown)`;
    out.push(`${INDENT}declare _retypes: (() => ${superType}) & ${above};`);
  }
  const classMethodLines = [...info.classMethods].flatMap(([name, declarations]) => {
    const overloads = declarations.filter((m) => m.body === undefined);
    return (overloads.length > 0 ? overloads : declarations).flatMap((m) =>
      renderClassMethod(info, name, m).split("\n"),
    );
  });
  if (classMethodLines.length + relationScopeLines.length > 0) {
    out.push(`${INDENT}declare protected _isA${info.name}: void;`);
  }
  const macros = [...added.values()].flat();
  return {
    classLines: out,
    retypesAttribute,
    interfaceLines,
    relationScopeLines,
    classMethodLines,
    macros: {
      interfaces: macros.flatMap(({ interfaces = [] }) =>
        interfaces.flatMap(({ from, name, typeArgument, members, repeatable, included }) => {
          if (typeArgument === undefined && !included)
            return [{ from, name, heritage: (type) => type, lines: () => [] }];
          const root = name.slice(name.lastIndexOf(".") + 1);
          if (!repeatable && info.extendsType(root, from)) return [];
          const typeOf = (type: string): string => {
            const applied = typeArgument === undefined ? type : `${type}<${typeArgument}>`;
            return included ? `import("@blazetrails/activesupport").Included<${applied}>` : applied;
          };
          const heritage = (type: string): string =>
            omitting(typeOf(type), declaredNames, opts.superName);
          const lines = (type: string): string[] =>
            (members?.(typeOf(type)) ?? [])
              .filter((member) => !declaredNames.has(member.name))
              .map((member) => `${INDENT}${member.name}: ${member.type};`);
          return [{ from, name, heritage, lines }];
        }),
      ),
      imports: macros.flatMap(({ imports = [] }) => imports),
    },
  };
}

function constructorType(info: ClassInfo, retypesAttribute: boolean, superName = AR_BASE): string {
  const isAbstract = info.classDecl.modifiers?.some(
    (m) => m.kind === ts.SyntaxKind.AbstractKeyword,
  );
  if (!isAbstract) return `typeof ${info.name}`;
  const type = `(new (attributes?: any, block?: any) => ${info.name}) & Omit<typeof ${info.name}, never>`;
  return retypesAttribute ? type : `${type} & ${superName}["constructor"]`;
}

function literalUnion(names: readonly string[]): string {
  return names.map((name) => JSON.stringify(name)).join(" | ") || "never";
}

function omitting(
  methods: string,
  declaredNames: ReadonlySet<string>,
  superName: string | undefined,
): string {
  const omitted = [
    ...(superName === undefined ? [] : [`keyof InstanceType<typeof ${superName}>`]),
    ...[...declaredNames].map((name) => JSON.stringify(name)),
  ];
  return omitted.length > 0 ? `Omit<${methods}, ${omitted.join(" | ")}>` : methods;
}

function attributeMethodFamily(attr: string, type: string): [string, string][] {
  const cap = attr.charAt(0).toUpperCase() + attr.slice(1);
  const change = `[${type}, ${type}] | null`;
  const options = "options?: { from?: unknown; to?: unknown }";
  return [
    [`${attr}PreviouslyChanged`, `(${options}): boolean | undefined`],
    [`${attr}Changed`, `(${options}): boolean | undefined`],
    [`${attr}Change`, `(): ${change}`],
    [`${attr}WillChange`, `(): unknown`],
    [`${attr}Was`, `(): ${type}`],
    [`${attr}PreviousChange`, `(): ${change}`],
    [`${attr}PreviouslyWas`, `(): ${type}`],
    [`restore${cap}`, `(): void`],
    [`clear${cap}Change`, `(): void`],
    [`isSavedChangeTo${cap}`, `(${options}): boolean | undefined`],
    [`savedChangeTo${cap}`, `(): ${change}`],
    [`${attr}BeforeLastSave`, `(): ${type}`],
    [`isWillSaveChangeTo${cap}`, `(${options}): boolean | undefined`],
    [`${attr}ChangeToBeSaved`, `(): ${change}`],
    [`${attr}InDatabase`, `(): ${type}`],
  ];
}

function decorateAttributes(
  columnCalls: readonly ColumnCall[],
  stringNames: ReadonlySet<string>,
): (l: RenderedLine) => RenderedLine {
  const decorators = new Map(
    columnCalls
      .filter((c) => c.kind === "enum" || c.kind === "serialize")
      .map((c) => [columnOf(c), c]),
  );
  const enumKeys = enumKeyUnions([...decorators.values()]);
  return (l) => {
    if (l.attribute?.attributeMethods && decorators.get(l.declaredName)?.kind === "serialize") {
      l = attributeLine(l.attribute.memberName, "unknown", l.declaredName);
    }
    const keys = l.attribute?.attributeMethods && enumKeys.get(l.declaredName);
    if (keys) return enumAttributeLine(l, keys);
    if (
      stringNames.has(l.declaredName) &&
      /^(number|bigint)\b/.test(l.attribute?.readerType ?? "")
    ) {
      const { memberName } = l.attribute!;
      return attributeLine(memberName, "string | null", l.declaredName, "string | number | null");
    }
    return l;
  };
}

function renderInheritedAttributes(
  classes: readonly SkippingAncestor[],
  superclasses: readonly TableClass[],
  opts: SynthesizeOptions,
): Map<string, RenderedLine> {
  const lines = new Map<string, RenderedLine>();
  const timeZoneAware = (name: string): boolean | undefined =>
    createTimeZoneConversionAttribute(name, classes, opts);
  for (const klass of [...superclasses].reverse()) {
    const columns = opts.schemaColumnsByTable?.[tableNameFor(klass)] ?? {};
    for (const [name, value] of Object.entries(columns)) {
      if (name !== "id") lines.set(name, renderSchemaColumn(name, value, timeZoneAware(name)));
    }
  }
  for (const call of opts.inheritedDeclarations?.columnCalls ?? []) {
    if (call.kind !== "attribute") continue;
    const nullable = opts.attributesNullable ?? false;
    for (const l of renderAttribute(call, nullable, timeZoneAware(call.name)))
      lines.set(call.name, l);
  }
  return lines;
}

function inheritedAttributeTypes(
  lines: ReadonlyMap<string, RenderedLine>,
  opts: SynthesizeOptions,
): Map<string, string> {
  const { columnCalls = [], superclasses = [] } = opts.inheritedDeclarations ?? {};
  const superclass = superclasses.at(-1);
  const decorated = decorateAttributes(
    columnCalls,
    superclass
      ? stringAttributes(superclass, superclasses.slice(0, -1), opts.modelMacros)
      : new Set(),
  );
  const types = new Map<string, string>();
  for (const [name, l] of lines) types.set(name, decorated(l).attribute!.readerType);
  const aliases = columnCalls.filter((c) => c.kind === "aliasAttribute");
  for (const _ of aliases) {
    for (const { name, target } of aliases) {
      const type = types.get(target);
      if (type !== undefined) types.set(name, type);
    }
  }
  return types;
}

function isNarrowed(type: string, inherited: string): boolean {
  const accepted = unionMembers(inherited);
  return (
    accepted.includes("unknown") ||
    unionMembers(type).every(
      (member) =>
        accepted.includes(member) || (member.startsWith('"') && accepted.includes("string")),
    )
  );
}

function unionMembers(type: string): string[] {
  const members = [""];
  let depth = 0;
  for (const [token] of type.matchAll(/"(?:[^"\\]|\\.)*"| \| |[^]/g)) {
    if (/^[([{<]$/.test(token)) depth++;
    if (/^[)\]}>]$/.test(token)) depth--;
    if (token === " | " && depth === 0) members.push("");
    else members[members.length - 1] += token;
  }
  return members.flatMap((member) =>
    /^\(.*\)$/.test(member) ? unionMembers(member.slice(1, -1)) : [member],
  );
}

function enumKeyUnions(
  calls: readonly ColumnCall[],
): Map<string, { keys: string; values: string }> {
  const out = new Map<string, { keys: string; values: string }>();
  for (const call of calls) {
    if (call.kind === "enum" && call.values.length > 0) {
      out.set(call.attr, {
        keys: call.values.map((v) => JSON.stringify(v)).join(" | "),
        values: call.mappedValues.join(" | "),
      });
    }
  }
  return out;
}

function enumAttributeLine(
  l: RenderedLine,
  { keys, values }: { keys: string; values: string },
): RenderedLine {
  const nullable = / \| null$/.test(l.attribute!.readerType);
  const suffix = nullable ? " | null" : "";
  const writer = values ? `${keys} | ${values}` : "unknown";
  return attributeLine(
    l.attribute!.memberName,
    `${keys}${suffix}`,
    l.declaredName,
    values ? `${writer}${suffix}` : writer,
  );
}

function boundKnownTarget(
  host: ClassInfo,
  opts: SynthesizeOptions,
): ((name: string) => boolean) | undefined {
  const predicate = opts.isKnownTarget;
  if (!predicate) return undefined;
  return (name: string) => predicate(name, host);
}

function renderSchemaColumnDeclares(
  info: ClassInfo,
  synthesizedInstanceNames: Set<string>,
  opts: SynthesizeOptions,
  columnCalls: readonly ColumnCall[],
): RenderedLine[] {
  const map = opts.schemaColumnsByTable;
  if (!map) return [];
  const cols = map[tableNameFor(info)];
  if (!cols) return [];
  const out: RenderedLine[] = [];
  const entries = Object.entries(cols).sort(([a], [b]) => a.localeCompare(b));
  const attributes = new Map(
    columnCalls.filter((c) => c.kind === "attribute").map((c) => [c.name, c]),
  );
  const classes = skippingClasses(info, opts);
  const composedCols = opts.composedOfColumns?.get(info.name);
  for (const [col, value] of entries) {
    if (synthesizedInstanceNames.has(col)) continue;
    if (info.existingMembers.has(col)) continue;
    if (opts.ancestors?.some((ancestor) => ancestor.existingMembers.has(col))) continue;
    if (col === "id") continue;
    if (composedCols?.has(col)) continue;
    if (info.skipSchemaColumns.has(col)) continue;
    const attribute = attributes.get(col);
    if (attribute) {
      const timeZoneAware = createTimeZoneConversionAttribute(col, classes, opts);
      out.push(...renderAttribute(attribute, opts.attributesNullable ?? false, timeZoneAware));
      continue;
    }
    out.push(renderSchemaColumn(col, value, createTimeZoneConversionAttribute(col, classes, opts)));
  }
  return out;
}

function renderSchemaColumn(
  col: string,
  value: SchemaColumnValue,
  timeZoneAware: boolean | undefined,
): RenderedLine {
  const keyLike = isForeignKeyColumn(col, value) || isDefaultTypedPrimaryKey(value);
  const tsType = keyLike ? KEY_TYPE : renderSchemaValueType(value, timeZoneAware);
  const writerType = keyLike ? KEY_TYPE : writerTsTypeFor(columnType(value), tsType);
  return attributeLine(renderDeclaredMemberName(col), tsType, col, writerType);
}

function primaryKeyColumns(
  klass: TableClass,
  opts: SynthesizeOptions,
): [name: string, type: string][] | undefined {
  const columns = opts.schemaColumnsByTable?.[tableNameFor(klass)];
  return (
    columns &&
    Object.entries(columns)
      .flatMap(([name, value]) =>
        typeof value !== "string" && value.primaryKey !== undefined
          ? [{ name, type: value.type, position: value.primaryKey }]
          : [],
      )
      .sort((a, b) => a.position - b.position)
      .map(({ name, type }) => [name, type])
  );
}

function primaryKeyType(
  [klass, ...superclasses]: readonly TableClass[],
  columnCalls: readonly RuntimeCall[],
  opts: SynthesizeOptions,
): { type: string; column: boolean; overrides: boolean; attribute?: AttributeCall } | undefined {
  const inherited = superclasses.find((c) => c.primaryKey !== undefined);
  const overrides =
    klass.primaryKey !== undefined &&
    klass.primaryKey !== (inherited ? inherited.primaryKey : "id") &&
    superclasses.some((c) => !c.abstract);
  const keys = primaryKeyColumns(klass, opts);
  if (keys && keys.length > 1) {
    const types = keys.map(([, type]) => primaryKeyTsType(type));
    return { type: `[${types.join(", ")}]`, column: true, overrides };
  }
  const configured = klass.primaryKey !== undefined ? klass : inherited;
  const name = keys?.[0]?.[0] ?? (configured ? configured.primaryKey : "id");
  const attribute = columnCalls.filter((c) => c.kind === "attribute").find((c) => c.name === name);
  const column = keys?.length === 1;
  if (!column && !overrides && klass.abstract) return undefined;
  if (attribute) {
    return { type: primaryKeyTsType(attribute.trailsType), column, overrides, attribute };
  }
  if (keys?.[0]) return { type: primaryKeyTsType(keys[0][1]), column, overrides };
  const id = opts.schemaColumnsByTable?.[tableNameFor(klass)]?.id;
  const isDefault = keys === undefined || (id !== undefined && isIntegerType(columnType(id)));
  if (name === "id" && isDefault) return { type: KEY_TYPE, column, overrides };
  return overrides ? { type: `${AR_IMPORT}.PrimaryKeyValue`, column, overrides } : undefined;
}

function inheritedPrimaryKeyType(
  superclasses: readonly TableClass[],
  opts: SynthesizeOptions,
): string | undefined {
  const { columnCalls = [] } = opts.inheritedDeclarations ?? {};
  const keys = superclasses.flatMap(
    (_, i) => primaryKeyType(superclasses.slice(i), columnCalls, opts) ?? [],
  );
  return (keys.find((key) => key.column || key.overrides || key.attribute) ?? keys[0])?.type;
}

function renderPrimaryKey(
  info: ClassInfo,
  superclasses: readonly TableClass[],
  opts: SynthesizeOptions,
): { type: string; column: boolean; isOwn: boolean } | undefined {
  const { columnCalls } = opts.inheritedDeclarations ?? {};
  const key = primaryKeyType(
    [info, ...superclasses],
    applyColumnCalls(columnCalls, info.calls),
    opts,
  );
  if (!key) return undefined;
  const { type, column, overrides, attribute } = key;
  const isOwn = column || overrides || (attribute !== undefined && info.calls.includes(attribute));
  if (isOwn || (superclasses.length === 0 && opts.superName === "Base")) {
    return { type, column, isOwn };
  }
  if (opts.superName === undefined) return undefined;
  const inherited = `InstanceType<typeof ${opts.superName}>["id"]`;
  const isUndeclared = `[${AR_IMPORT}.PrimaryKeyValue] extends [${inherited}]`;
  return { type: `${isUndeclared} ? ${type} : ${inherited}`, column, isOwn };
}

function skippingClasses(info: ClassInfo, opts: SynthesizeOptions): SkippingAncestor[] {
  const elsewhere = opts.inheritedDeclarations?.skipTimeZoneConversionForAttributes;
  return [
    elsewhere ? { name: info.name, skipTimeZoneConversionForAttributes: elsewhere } : info,
    ...(opts.inheritedDeclarations?.ancestors ?? []),
  ];
}

function createTimeZoneConversionAttribute(
  name: string,
  classes: readonly SkippingAncestor[],
  opts: SynthesizeOptions,
): boolean | undefined {
  if (!opts.timeZoneAwareAttributes) return opts.timeZoneAwareAttributes;
  const skipped = skipTimeZoneConversionForAttributes(classes);
  return skipped && !skipped.has(name);
}

function skipTimeZoneConversionForAttributes(
  classes: readonly SkippingAncestor[],
): ReadonlySet<string> | undefined {
  const index = classes.findIndex((klass) => klass.skipTimeZoneConversionForAttributes);
  if (index === -1) return new Set();
  const { names, ancestors, dynamic } = classes[index].skipTimeZoneConversionForAttributes!;
  if (dynamic) return undefined;
  const skipped = new Set(names);
  const above = classes.slice(index + 1);
  for (const ancestor of ancestors) {
    const indexOf = (name: string): number => above.findIndex((klass) => klass.name === name);
    const named = ancestor === SUPERCLASS ? 0 : indexOf(ancestor);
    const from = named === -1 && ancestor === "Base" ? indexOf("ActiveRecord.Base") : named;
    if (from === -1 && (ancestor === "Base" || ancestor === "ActiveRecord.Base")) continue;
    const inherited =
      from === -1 ? undefined : skipTimeZoneConversionForAttributes(above.slice(from));
    if (!inherited) return undefined;
    for (const name of inherited) skipped.add(name);
  }
  return skipped;
}

function primaryKeyTsType(type: string): string {
  if (isIntegerType(type)) return "number";
  if (type === "array") return `${AR_IMPORT}.PrimaryKeyScalar[]`;
  const tsType = tsTypeFor(type);
  return tsType === "unknown" ? `${AR_IMPORT}.PrimaryKeyScalar` : tsType;
}

export function defaultTableName(className: string, prefix = ""): string {
  return `${prefix}${pluralize(underscore(className))}`;
}

type TableClass = Pick<ClassInfo, "name" | "tableName" | "tableNamePrefix" | "primaryKey"> &
  Partial<Pick<ClassInfo, "abstract">>;

export function tableNameFor(info: TableClass): string {
  return info.tableName ?? defaultTableName(info.name, info.tableNamePrefix);
}

const KEY_TYPE = "string | number | bigint | null | undefined";

function isForeignKeyColumn(col: string, value: SchemaColumnValue): boolean {
  if (col === "id" || !col.endsWith("_id")) return false;
  return isIntegerType(columnType(value));
}

function columnType(value: SchemaColumnValue): string {
  return typeof value === "string" ? value : value.type;
}

function isIntegerType(type: string): boolean {
  return type === "integer" || type === "big_integer" || type === "bigint";
}

function isDefaultTypedPrimaryKey(value: SchemaColumnValue): boolean {
  return typeof value !== "string" && value.primaryKey !== undefined && value.type === "bigint";
}

function renderSchemaValueType(value: SchemaColumnValue, timeZoneAware?: boolean): string {
  if (typeof value === "string") return tsTypeFor(value, timeZoneAware);
  let tsT = tsTypeFor(value.type, timeZoneAware);
  if (value.type === "array" && value.arrayElementType) {
    const elType = tsTypeFor(value.arrayElementType);
    tsT = elType.includes("|") ? `(${elType})[]` : `${elType}[]`;
  }
  if (value.null !== false) tsT = tsT.includes("|") ? `(${tsT}) | null` : `${tsT} | null`;
  return tsT;
}

function renderDeclaredMemberName(name: string): string {
  return isValidIdentifier(name) ? name : JSON.stringify(name);
}

function isValidIdentifier(name: string): boolean {
  if (name.length === 0) return false;
  const identifierScanner = ts.createScanner(true);
  identifierScanner.setText(name);
  const token = identifierScanner.scan();
  return token === ts.SyntaxKind.Identifier && identifierScanner.getTokenEnd() === name.length;
}

function collectConflictingCollections(info: ClassInfo, opts: SynthesizeOptions): Set<string> {
  const out = new Set<string>();
  const ancestors = opts.ancestors;
  if (!ancestors || ancestors.length === 0) return out;
  const inheritedCollections = new Set<string>();
  for (const anc of ancestors) {
    for (const call of anc.calls) {
      if (call.kind === "hasMany" || call.kind === "hasAndBelongsToMany") {
        inheritedCollections.add(call.name);
      }
    }
  }
  for (const call of info.calls) {
    if (call.kind !== "hasMany" && call.kind !== "hasAndBelongsToMany") continue;
    if (inheritedCollections.has(call.name)) out.add(call.name);
  }
  return out;
}

function collectConflictingSingulars(info: ClassInfo, opts: SynthesizeOptions): Set<string> {
  const out = new Set<string>();
  const ancestors = opts.ancestors;
  if (!ancestors || ancestors.length === 0) return out;
  const aliases = opts.classNameAliases;
  const targets = opts.associationTargets;
  const superNameOf = opts.superNameOf;

  const isKnownTarget = boundKnownTarget(info, opts);
  const target = (host: ClassInfo, call: AssociationCall): string =>
    call.options["polymorphic"] === "true"
      ? AR_BASE
      : resolveTarget(host, call, aliases, targets, isKnownTarget);
  const shortName = (t: string): string => t.replace(/^import\("\.[^"]*"\)\./, "");
  const extendsTarget = (sub: string, sup: string): boolean =>
    classExtends(shortName(sub), shortName(sup), superNameOf);
  const inherited = new Map<string, string>();
  for (const anc of [...ancestors].reverse()) {
    for (const call of anc.calls) {
      if (call.kind !== "belongsTo" && call.kind !== "hasOne") continue;
      const prev = inherited.get(call.name);
      const t = target(anc, call);
      if (prev === undefined || t === prev || extendsTarget(t, prev)) {
        inherited.set(call.name, t);
      }
    }
  }
  for (const call of info.calls) {
    if (call.kind !== "belongsTo" && call.kind !== "hasOne") continue;
    const base = inherited.get(call.name);
    if (base === undefined) continue;
    const ownTarget = target(info, call);
    if (ownTarget === base || base === AR_BASE || extendsTarget(ownTarget, base)) continue;
    out.add(call.name);
  }
  return out;
}

function classExtends(
  sub: string,
  sup: string,
  superNameOf: ReadonlyMap<string, string> | undefined,
): boolean {
  if (!superNameOf) return false;
  const seen = new Set<string>();
  let current: string | undefined = superNameOf.get(sub);
  while (current && !seen.has(current)) {
    if (current === sup) return true;
    seen.add(current);
    current = superNameOf.get(current);
  }
  return false;
}

interface RenderedLine {
  text: string;
  declaredName: string;
  isStatic: boolean;
  skipIfPresent: boolean;
  attribute?: {
    memberName: string;
    readerType: string;
    writerType?: string;
    attributeMethods?: boolean;
  };
  relationScope?: string;
  unlessDefined?: boolean;
}

function renderCall(
  info: ClassInfo,
  call: RuntimeCall,
  aliases: ReadonlyMap<string, string> | undefined,
  targets: ReadonlyMap<string, string> | undefined,
  attributesNullable: boolean,
  isKnownTarget: ((name: string) => boolean) | undefined,
  timeZoneAware: (name: string) => boolean | undefined,
  isRequired: (call: AssociationCall) => boolean,
  added: readonly MacroMembers[] = [],
): RenderedLine[] {
  switch (call.kind) {
    case "attribute":
      return renderAttribute(call, attributesNullable, timeZoneAware(call.name));
    case "hasMany":
    case "hasAndBelongsToMany":
      return renderCollectionAssoc(info, call, aliases, targets, isKnownTarget);
    case "belongsTo":
    case "hasOne":
      return renderSingularAssoc(info, call, aliases, targets, isKnownTarget, isRequired(call));
    case "hasSecurePassword":
      return renderSecurePassword(call);
    case "hasSecureToken":
      return renderSecureToken(call);
    case "storeAccessor":
      return call.accessors.flatMap(renderStoreAccessor);
    case "delegatedType":
      return renderDelegatedType(info, call);
    case "acceptsNestedAttributesFor":
      return renderNestedAttributes(call);
    case "scope":
      return renderScope(info, call);
    case "enum":
      return renderEnum(info, call);
    case "aliasAttribute":
    case "serialize":
      return [];
    case "macro":
      return added.flatMap((members) => renderMacro(info, members));
  }
}

/** @noRailsEquivalent PERMANENT */
export const CLASS_METHODS: ReadonlySet<string> = new Set(
  `
  abstractClass acceptsNestedAttributesFor adapterClass afterCommit afterCreate
  afterCreateCommit afterDestroy afterDestroyCommit afterFind afterInitialize afterRollback
  afterSave afterSaveCommit afterTouch afterUpdate afterUpdateCommit afterValidation
  aggregateReflections aliasAttribute aliasAttributeMethodDefinition aliasesByAttributeName all
  allTimestampAttributesInModel allocate and annotate appendToConnectedToStack
  applyPendingAttributeModifications arelTable aroundCreate aroundDestroy aroundSave
  aroundUpdate assertValidEnumDefinitionValues assertValidEnumOptions asyncAverage asyncCount
  asyncCountBySql asyncFindBySql asyncIds asyncMaximum asyncMinimum asyncPick asyncPluck
  asyncSum asynchronousQueriesSession asynchronousQueriesTracker attrReadonly attribute
  attributeAlias attributeAliases attributeMethodAffix attributeMethodPatterns
  attributeMethodPatternsCache attributeMethodPatternsMatching attributeMethodPrefix
  attributeMethodSuffix attributeNames attributeTypes attributesBuilder attributesForInspect
  authenticateBy automaticScopeInversing automaticallyInvertPluralAssociations average baseClass
  beforeCommit beforeCreate beforeDestroy beforeSave beforeUpdate beforeValidation belongsTo
  belongsToRequiredByDefault benchmark build buildExplainClause buildMangledName cache
  cacheTimestampFormat cacheVersioning cachedFindByStatement calculate clearCacheBang
  clearQueryCachesForCurrentThread clearValidatorsBang collectingQueriesForExplain
  collectionCacheKey collectionCacheVersioning columnDefaults columnForAttribute columnNames
  columns columnsHash combineSignedIdPurposes composedOf computeType configurations connectedTo
  connectedToAllShards connectedToMany connectingTo connection connectionClass
  connectionClassForSelf connectionDbConfig connectionHandler connectionPool
  connectionSpecificationName connectsTo contentColumns count countBySql
  counterCachedAssociationNames create createBang createOrFindBy createOrFindByBang createWith
  currentPreventingWrites currentRole currentScope currentShard currentTimeFromProperTimezone
  currentTransaction decorateAttributes decrementCounter defaultColumnSerializer
  defaultConnectionHandler defaultExtensions defaultRole defaultScope defaultScopeOverride
  defaultScoped defaultScopes defaultShard defineAttribute defineAttributeMethod
  defineAttributeMethodPattern defineAttributeMethods defineCall defineCallbacks
  defineDelegatedTypeMethods defineMethodAttribute defineModelCallbacks defineProxyCall
  definedEnums delegatedType delete deleteAll deleteBy descendants destroy destroyAll
  destroyAssociationAsyncBatchSize destroyAssociationAsyncJob destroyBy detectEnumConflictBang
  detectNegativeEnumConditionsBang deterministicEncryptedAttributes disallowRawSqlBang
  discriminateClassForRecord distinct dup eagerLoad eagerlyGenerateAliasAttributeMethods
  encryptedAttributes encrypts ensureSchemaLoaded enum enumerateColumnsInSelectStatements
  establishConnection except excluding execExplain extending extractAssociated fifth fifthBang
  filterAttributes find findBy findByBang findBySql findByTokenFor findByTokenForBang findEach
  findInBatches findOrCreateBy findOrCreateByBang findOrInitializeBy findSigned findSignedBang
  findSoleBy findStiClass first firstBang firstOrCreate firstOrCreateBang firstOrInitialize
  fortyTwo fortyTwoBang fourth fourthBang from fullTableNamePrefix fullTableNameSuffix
  generateAliasAttributeMethods generateAliasAttributes generateAssociationWriter
  generateRelationMethod generateUniqueSecureToken generatedAssociationMethods
  generatedAttributeMethods generatedRelationMethods generatedTokenVerifier generatesTokenFor
  getCallbacks getPrimaryKey globalCurrentScope group hasAndBelongsToMany hasAttribute hasMany
  hasManyInversing hasOne hasSecurePassword hasSecureToken having hookAttributeType
  humanAttributeName ids ignoredColumns immutableStringsByDefault implicitOrderColumn inBatches
  inOrderOf includeRootInJson includes incrementCounter inheritanceColumn initializeClone
  initializeFindByCache initializeGeneratedModules insert insertAll insertAllBang insertBang
  inspect inspectionFilter instantiate instantiateInstanceOf internalMetadataTableName
  invertWhere isAbstractClass isAggregateReflections isAny isApplicationRecordClass
  isAttributeAlias isAttributeAliases isAttributeMethod isAttributeMethodPatterns
  isAttributeMethodsGenerated isAttributesForInspect isAutomaticScopeInversing
  isAutomaticallyInvertPluralAssociations isBaseClass isBelongsToRequiredByDefault
  isCacheTimestampFormat isCacheVersioning isCollectionCacheVersioning isCompositePrimaryKey
  isConnected isConnectedTo isConnectionClass isCounterCacheColumn
  isCounterCachedAssociationNames isDangerousAttributeMethod isDefaultColumnSerializer
  isDefaultConnectionHandler isDefaultRole isDefaultShard isDefinedEnums
  isDescendsFromActiveRecord isEncryptedAttributes isEnumerateColumnsInSelectStatements isExists
  isFinderNeedsTypeCondition isHasManyInversing isImmutableStringsByDefault
  isImplicitOrderColumn isIncludeRootInJson isInstanceMethodAlreadyImplemented
  isInternalMetadataTableName isLockOptimistically isLogger isMany isNestedAttributesOptions
  isNone isNormalizedAttributes isOne isParamDelimiter isPartialInserts isPartialUpdates
  isPluralizeTableNames isPrefetchPrimaryKey isPrimaryClass isPrimaryKeyPrefixType
  isReadonlyAttribute isRecordTimestamps isRunCommitCallbacksOnFirstSavedInstancesInTransaction
  isSchemaMigrationsTableName isScopeAttributes isShardSelector isShardSwappingProhibited
  isSharded isSignedIdVerifierSecret isSkipTimeZoneConversionForAttributes isStoreFullClassName
  isStoreFullStiClass isStrictLoadingByDefault isStrictLoadingMode isTableNamePrefix
  isTableNameSuffix isTimeZoneAwareAttributes isTimeZoneAwareTypes joins last lastBang
  leaseConnection leftJoins leftOuterJoins length limit loadSchema loadSchemaBang
  loadSchemaFromAdapter localStoredAttributes lock lockOptimistically lockingColumn
  lockingEnabled logger lookupAncestors maximum merge methodMissing minimum modelName name
  nestedAttributesOptions new nextSequenceValue noTouching none normalizeValueFor
  normalizedAttributes normalizedReflections normalizes offset only onlyColumns optimizerHints
  or order paramDelimiter partialInserts partialUpdates pendingAttributeModifications pick pluck
  pluralizeTableNames polymorphicClassFor polymorphicName poolTransactionIsolationLevel
  predicateBuilder predicateForValidationContext preload primaryAbstractClass primaryKey
  primaryKeyPrefixType prohibitShardSwapping protectedEnvironments prototype queryConstraints
  queryConstraintsList quotedPrimaryKey quotedTableName raiseConflictError readonly
  readonlyAttributes recordTimestamps references reflectOnAggregation reflectOnAllAggregations
  reflectOnAllAssociations reflectOnAllAutosaveAssociations reflectOnAssociation reflections
  regroup relation releaseConnection reloadSchemaFromCache removeConnection renderBind reorder
  reselect resetCallbacks resetColumnInformation resetCounters resetDefaultAttributes
  resetDefaultAttributesBang resetPrimaryKey resetSequenceName resetTableName
  resolveAttributeName resolveConfigForConnection resolveTypeName respondToMissing
  retrieveConnection rewhere runCommitCallbacksOnFirstSavedInstancesInTransaction sanitizeSql
  sanitizeSqlArray sanitizeSqlForAssignment sanitizeSqlForConditions sanitizeSqlForOrder
  sanitizeSqlHashForAssignment sanitizeSqlLike schemaCache schemaMigrationsTableName scope
  scopeAttributes scopeForAssociation scopeRegistry second secondBang secondToLast
  secondToLastBang select sequenceName serialize setCallback setCallbacks setCurrentScope
  setDefineMethodAttribute setGlobalCurrentScope shardKeys shardSelector signedIdVerifier
  signedIdVerifierSecret skipCallback skipTimeZoneConversionForAttributes sole
  sourceAttributeFromPreservedAttribute stiClassFor stiName store storeAccessor
  storeFullClassName storeFullStiClass storedAttributes strictLoading strictLoadingByDefault
  strictLoadingMode subclassFromAttributes subclasses sum suppress symbolColumnToString
  tableExists tableName tableNamePrefix tableNameSuffix take takeBang third thirdBang
  thirdToLast thirdToLastBang timeZoneAwareAttributes timeZoneAwareTypes
  timestampAttributesForCreate timestampAttributesForCreateInModel timestampAttributesForUpdate
  timestampAttributesForUpdateInModel toParam tokenDefinitions touchAll touchAttributesWithTime
  transaction typeCaster typeForAttribute uncached undefineAttributeMethods unscope unscoped
  update updateAll updateBang updateCounters upsert upsertAll usingSingleTableInheritance
  validate validates validatesAbsenceOf validatesAcceptanceOf validatesAssociated validatesBang
  validatesComparisonOf validatesConfirmationOf validatesEach validatesExclusionOf
  validatesFormatOf validatesInclusionOf validatesLengthOf validatesNumericalityOf
  validatesPresenceOf validatesSizeOf validatesUniquenessOf validatesWith validators
  validatorsOn where whilePreventingWrites with withConnection withPoolTransactionIsolationLevel
  withRecursive withRoleAndShard without yamlEncoder
`
    .trim()
    .split(/\s+/),
);

function renderAttribute(
  call: AttributeCall,
  nullable: boolean,
  timeZoneAware: boolean | undefined,
): RenderedLine[] {
  if (call.name === "id") return [];
  const memberName = renderDeclaredMemberName(call.name);
  if (isForeignKeyColumn(call.name, call.trailsType)) {
    return [attributeLine(memberName, KEY_TYPE, call.name, KEY_TYPE)];
  }
  const tsType = tsTypeFor(call.trailsType, timeZoneAware);
  const rendered = nullable
    ? tsType.includes("|")
      ? `(${tsType}) | null`
      : `${tsType} | null`
    : tsType;
  return [
    attributeLine(memberName, rendered, call.name, writerTsTypeFor(call.trailsType, rendered)),
  ];
}

function renderCollectionAssoc(
  info: ClassInfo,
  call: AssociationCall,
  aliases?: ReadonlyMap<string, string>,
  targets?: ReadonlyMap<string, string>,
  isKnownTarget?: (name: string) => boolean,
): RenderedLine[] {
  const target = resolveTarget(info, call, aliases, targets, isKnownTarget);
  const memberName = renderDeclaredMemberName(call.name);
  return [
    line(`declare ${memberName}: ${AR_IMPORT}.AssociationProxy<${target}>;`, call.name, false),
  ];
}

function renderSingularAssoc(
  info: ClassInfo,
  call: AssociationCall,
  aliases?: ReadonlyMap<string, string>,
  targets?: ReadonlyMap<string, string>,
  isKnownTarget?: (name: string) => boolean,
  isRequired = false,
): RenderedLine[] {
  const polymorphic = call.options["polymorphic"] === "true";
  const target = polymorphic ? AR_BASE : resolveTarget(info, call, aliases, targets, isKnownTarget);
  const memberName = renderDeclaredMemberName(call.name);
  const read = !polymorphic && isRequired ? target : `${target} | null`;
  const readerType = notLoaded(read, `.includes('${call.name}')`, info.name, call.name);
  return [
    {
      ...line(`declare ${memberName}: ${readerType};`, call.name, false),
      attribute: { memberName, readerType, writerType: `${target} | null` },
    },
  ];
}

function notLoaded(read: string, load: string, model: string, member: string): string {
  const hint = `${load} in the controller, typed Preloaded<${model}, '${member}'>`;
  return `${read} | ${AR_IMPORT}.AssociationNotLoaded<${read}, "${hint}">`;
}

interface InheritedBelongsTo {
  calls: ReadonlyMap<string, AssociationCall>;
  required: ReadonlySet<string>;
  superclasses: readonly TableClass[];
}

function readInheritedBelongsTo(opts: SynthesizeOptions): InheritedBelongsTo {
  const calls = new Map<string, AssociationCall>();
  const required = new Set<string>();
  const superclasses = (opts.inheritedDeclarations?.associating ?? []).map((klass) => ({
    ...klass,
    tableNamePrefix: opts.tableNamePrefixes?.[klass.fileName],
  }));
  for (const klass of [...superclasses].reverse()) {
    for (const call of klass.calls) calls.set(call.name, call);
    for (const call of calls.values())
      if (isRequiredForeignKey(klass, call, opts.schemaColumnsByTable)) required.add(call.name);
  }
  return { calls, required, superclasses };
}

function staysRequired(
  info: ClassInfo,
  call: AssociationCall,
  { required, superclasses }: InheritedBelongsTo,
  schema: SynthesizeOptions["schemaColumnsByTable"],
): boolean {
  if (call.kind !== "belongsTo" || !required.has(call.name)) return false;
  const table = [info, ...superclasses].find((klass) => schema?.[tableNameFor(klass)]);
  const column = table && foreignKeyColumn(table, call, schema);
  return column === undefined || column.null === false;
}

function renderInheritedBelongsTo(
  info: ClassInfo,
  { calls, required }: InheritedBelongsTo,
  opts: SynthesizeOptions,
): RenderedLine[] {
  const own = new Set(info.calls.filter(isAssociationCall).map(({ name }) => name));
  return [...calls.values()].flatMap((call) => {
    if (opts.superName === undefined || own.has(call.name) || required.has(call.name)) return [];
    if (!isRequiredForeignKey(info, call, opts.schemaColumnsByTable)) return [];
    const inherited = `InstanceType<typeof ${opts.superName}>[${JSON.stringify(call.name)}]`;
    const written = `Exclude<${inherited}, ${AR_IMPORT}.AssociationNotLoaded<unknown, string>>`;
    const read = `NonNullable<${written}>`;
    const readerType = notLoaded(read, `.includes('${call.name}')`, info.name, call.name);
    return [accessorLine(call.name, readerType, written)];
  });
}

function isRequiredForeignKey(
  info: TableClass,
  call: AssociationCall,
  schema?: SynthesizeOptions["schemaColumnsByTable"],
): boolean {
  if (call.kind !== "belongsTo" || call.options["polymorphic"] === "true" || !schema) return false;
  return foreignKeyColumn(info, call, schema)?.null === false;
}

function foreignKeyColumn(
  info: TableClass,
  call: AssociationCall,
  schema?: SynthesizeOptions["schemaColumnsByTable"],
): Exclude<SchemaColumnValue, string> | undefined {
  const explicit = call.options["foreignKey"];
  const fk =
    explicit === undefined ? `${underscore(call.name)}_id` : /^["'`](.*)["'`]$/.exec(explicit)?.[1];
  const value = fk === undefined ? undefined : schema?.[tableNameFor(info)]?.[fk];
  return typeof value === "string" ? undefined : value;
}

function accessorLine(name: string, readerType: string, writerType: string): RenderedLine {
  const memberName = renderDeclaredMemberName(name);
  return {
    ...line(`declare ${memberName}: ${readerType};`, name, false),
    attribute: { memberName, readerType, writerType },
  };
}

function methodLine(name: string, type: string, isStatic = false): RenderedLine {
  const prefix = isStatic ? "declare static" : "declare";
  return line(`${prefix} ${renderDeclaredMemberName(name)}: ${type};`, name, isStatic);
}

const DURATION = `import("@blazetrails/activesupport").Duration`;

function renderSecurePassword(call: SecurePasswordCall): RenderedLine[] {
  const { attribute } = call;
  const authenticate = "(unencryptedPassword: unknown) => false | this";
  const lines = [
    ...["", "Confirmation", "Challenge"].map((suffix) =>
      accessorLine(`${attribute}${suffix}`, "string | null", "unknown"),
    ),
    methodLine(`${attribute}Salt`, "string | null"),
    methodLine(`authenticate${camelize(attribute)}`, authenticate),
  ];
  if (attribute === "password") lines.push(methodLine("authenticate", authenticate));
  if (call.resetToken === null) return lines;
  const find = `findBy${camelize(attribute)}ResetToken`;
  const receiver = "<T>(this: { prototype: T }, token: unknown)";
  return [
    ...lines,
    methodLine(`${attribute}ResetToken`, "string"),
    methodLine(
      `${attribute}ResetTokenExpiresIn`,
      call.resetToken === "byDefault" ? DURATION : `${DURATION} | number | undefined`,
    ),
    methodLine(find, `${receiver} => Promise<T | null>`, true),
    methodLine(`${find}Bang`, `${receiver} => Promise<T>`, true),
  ];
}

function renderSecureToken(call: SecureTokenCall): RenderedLine[] {
  return [
    methodLine(camelize(`regenerate_${call.attribute}`, false), "() => Promise<true | undefined>"),
  ];
}

function renderStoreAccessor(accessor: string): RenderedLine[] {
  const cap = accessor.charAt(0).toUpperCase() + accessor.slice(1);
  const change = "() => [unknown, unknown] | null";
  return [
    accessorLine(accessor, "unknown", "unknown"),
    methodLine(`${accessor}Changed`, "() => boolean"),
    methodLine(`${accessor}Change`, change),
    methodLine(`${accessor}Was`, "() => unknown"),
    methodLine(`isSavedChangeTo${cap}`, "() => boolean"),
    methodLine(`savedChangeTo${cap}`, change),
    methodLine(`${accessor}BeforeLastSave`, "() => unknown"),
  ];
}

const INQUIRER = "String & { readonly [query: `is${string}`]: () => boolean }";

function renderDelegatedType(info: ClassInfo, call: DelegatedTypeCall): RenderedLine[] {
  const { name: role, types, primaryKey } = call;
  return [
    methodLine(`${role}Types`, "string[]", true),
    methodLine(`${role}Class`, `typeof ${AR_BASE}`),
    methodLine(`${role}Name`, INQUIRER),
    methodLine(`build${camelize(role)}`, `(...params: unknown[]) => ${AR_BASE}`),
    ...types.flatMap((typeName) => {
      const scope = tableize(typeName).replace(/\//g, "_");
      const singular = singularize(scope);
      const singularName = camelize(singular, false);
      const read = `${AR_BASE} | null`;
      return [
        scopeLine(info, camelize(scope, false), []),
        methodLine(`is${camelize(singular)}`, "() => boolean"),
        methodLine(singularName, notLoaded(read, `.includes('${role}')`, info.name, role)),
        ...(primaryKey === null
          ? []
          : [methodLine(camelize(`${singular}_${primaryKey}`, false), KEY_TYPE)]),
      ];
    }),
  ];
}

function renderNestedAttributes(call: NestedAttributesCall): RenderedLine[] {
  return call.names.map((name) =>
    methodLine(
      `set${camelize(`${name}_attributes`)}`,
      "(attributes: unknown) => Promise<void> | void",
    ),
  );
}

function renderMacro(
  info: ClassInfo,
  { members = [], scopes = [], unlessDefined }: MacroMembers,
): RenderedLine[] {
  return [
    ...members.map(({ name, type, static: isStatic = false, readonly = false }) =>
      line(
        `declare ${isStatic ? "static " : ""}${readonly ? "readonly " : ""}${renderDeclaredMemberName(name)}: ${type};`,
        name,
        isStatic,
      ),
    ),
    ...scopes
      .map((scope) => (typeof scope === "string" ? { name: scope, params: [] } : scope))
      .filter(({ name }) => !CLASS_METHODS.has(name))
      .map(({ name, params }) => scopeLine(info, name, params)),
  ].map((l) => (l.isStatic ? { ...l, unlessDefined } : l));
}

function renderScope(info: ClassInfo, call: ScopeCall): RenderedLine[] {
  return [
    scopeLine(info, call.name, call.paramsAfterThis, call.typeParameters, scopeReturn(info, call)),
  ];
}

const QUERY_METHODS =
  /^(all|distinct|eagerLoad|excluding|group|having|includes|inOrderOf|joins|left(Outer)?Joins|limit|lock|none|offset|order|preload|readonly|references|reorder|reverseOrder|rewhere|select|unscope|where|without)$/;

function scopeReturn(info: ClassInfo, call: ScopeCall): string | undefined {
  const membersOf = (text: string): string[] =>
    [...text.matchAll(/ extends \{ "([^"]+)":/g)].map(([, name]) => name);
  const reached = new Set<string>();
  const reach = ({ returns = [] }: ScopeCall): void => {
    const texts = returns.map(({ type = "", through = "" }) => type + through);
    for (const name of texts.flatMap(membersOf)) {
      if (reached.has(name)) continue;
      reached.add(name);
      for (const c of info.calls) if (c.kind === "scope" && c.name === name) reach(c);
    }
  };
  reach(call);
  const isRead = !reached.has(call.name) && !info.classDecl.typeParameters;
  const render = (text: string | undefined): string | undefined => {
    if (!text?.includes(SCOPE_RELATION))
      return call.isAsync || !/^(undefined|null|false)$/.test(text ?? "null") ? text : undefined;
    const isPlain =
      /(^__Relation|__R : unknown\))$/.test(text) &&
      !/; \(|Iterable<infer/.test(text) &&
      membersOf(text).every((name) => QUERY_METHODS.test(name));
    if (isPlain && !call.isAsync) return undefined;
    if (!isRead) return reached.has(call.name) && /__R : unknown\)$/.test(text) ? undefined : "any";
    const holder = new RegExp(`${SCOPE_RELATION}(?: extends \\{ "([^"]+)":)?`, "g");
    return text.replace(holder, (found, name: string | undefined) => {
      const isOwn = name && info.existingStaticMembers.has(name) && !CLASS_METHODS.has(name);
      const type = isOwn ? `(typeof ${info.name})` : `${AR_IMPORT}.Relation<${info.name}>`;
      return found.replace(SCOPE_RELATION, type);
    });
  };
  const types = (call.returns ?? []).map((returned) => {
    if (!returned.type && !returned.through)
      return call.isAsync || returned.isFalsy ? undefined : "any";
    const [type, through] = [render(returned.type), render(returned.through)];
    if (!type || !through) return type ?? through;
    return `(${type} extends infer __T ? [unknown] extends [__T] ? ${through} : __T : never)`;
  });
  const union = (none: string): string =>
    [...new Set(types.map((t) => t ?? none))].join(" | ") || "never";
  if (call.isAsync) return `Promise<Awaited<${union("unknown")}>>`;
  return types.some((type) => type) ? union("null") : undefined;
}

function renderClassMethod(info: ClassInfo, name: string, m: ts.MethodDeclaration): string {
  const text = (node: ts.Node): string => node.getText();
  const typeParameters = m.typeParameters ?? [];
  const isThis = (p: ts.ParameterDeclaration): boolean => text(p.name) === "this";
  const receiver = m.parameters.find(isThis)?.type;
  const inferred = receiver ? inferTypeParameters(receiver, [...typeParameters]) : undefined;
  const typeArguments = typeParameters.map((t) => t.name.text).join(", ");
  const method = isValidIdentifier(name)
    ? `typeof ${info.name}.${name}${typeArguments && `<${typeArguments}>`}`
    : `(typeof ${info.name})[${JSON.stringify(name)}]`;
  const parameters = m.parameters.filter((p) => !isThis(p));
  const isOptional = (p: ts.ParameterDeclaration): boolean =>
    Boolean(p.initializer ?? p.questionToken ?? p.dotDotDotToken);
  const params = parameters.map((p, i) => {
    const type = p.type ? text(p.type) : `Parameters<${method}>[${i}]`;
    const param = ts.isIdentifier(p.name) ? p.name.text : `arg${i}`;
    if (p.dotDotDotToken) return `...${param}: ${type}`;
    if (!isOptional(p)) return `${param}: ${type}`;
    return parameters.slice(i).every(isOptional)
      ? `${param}?: ${type}`
      : `${param}: ${type} | undefined`;
  });
  const generics = typeParameters.map(text);
  let record = `${info.name} | { _retypes(): ${info.name} }`;
  if (inferred !== undefined && inferred.names.size > 0) {
    record = "__Record";
    const model = `typeof ${info.name} & (new (attributes?: any) => __Record) & { prototype: __Record }`;
    const constraint = (t: ts.TypeParameterDeclaration): string =>
      t.constraint ? ` extends ${text(t.constraint)}` : "";
    const [bound, free] = [true, false].map((isBound) =>
      typeParameters.filter((t) => inferred.names.has(t.name.text) === isBound),
    );
    generics.splice(
      0,
      generics.length,
      `__Record extends ${info.name}`,
      ...bound.map(
        (t) =>
          `${t.name.text}${constraint(t)} = (${model}) extends ${inferred.pattern} ? ${t.name.text} : never`,
      ),
      ...free.map((t) =>
        t.defaultType ? text(t) : `${text(t)} = ${t.constraint ? text(t.constraint) : "unknown"}`,
      ),
    );
  }
  return `${renderDeclaredMemberName(name)}${generics.length > 0 ? `<${generics.join(", ")}>` : ""}(${[`this: { _take?: ${record} | null }`, ...params].join(", ")}): ${m.type ? text(m.type) : `ReturnType<${method}>`};`;
}

function inferTypeParameters(
  receiver: ts.TypeNode,
  typeParameters: readonly ts.TypeParameterDeclaration[],
): { pattern: string; names: Set<string> } {
  const names = new Set<string>();
  const start = receiver.getStart();
  let pattern = receiver.getText();
  const edits: { from: number; to: number; text: string }[] = [];
  const visit = (node: ts.Node): void => {
    const parameter =
      ts.isTypeReferenceNode(node) &&
      typeParameters.find((t) => t.name.text === node.typeName.getText());
    if (parameter) {
      names.add(parameter.name.text);
      const constraint = parameter.constraint ? ` extends ${parameter.constraint.getText()}` : "";
      edits.push({
        from: node.getStart() - start,
        to: node.getEnd() - start,
        text: `(infer ${parameter.name.text}${constraint})`,
      });
    } else {
      node.forEachChild(visit);
    }
  };
  visit(receiver);
  for (const { from, to, text } of edits.reverse()) {
    pattern = pattern.slice(0, from) + text + pattern.slice(to);
  }
  return { pattern: `(${pattern})`, names };
}

const NAMED_MODEL = /\bRelation<((?:import\("[^"]+"\)\.)?(?!any\b|__)[\w$.]+)[,>]/g;
const CALLED_CLASS = " extends { prototype: infer __P";

function calledClasses(text: string): string[] {
  return [...text.matchAll(RegExp(CALLED_CLASS.replace("{", "\\{"), "g"))].flatMap(({ index }) => {
    let start = index;
    for (let depth = 0; start > 0; start--) {
      if (depth === 0 && text.slice(0, start).endsWith("? ")) break;
      const char = text[start - 1];
      if (/[)\]}]/.test(char) || (char === ">" && text[start - 2] !== "=")) depth++;
      if (/[([{<]/.test(char)) depth--;
    }
    const klass = text.slice(start, index).replace(/^NonNullable<(.*)>$/, "$1");
    return /^(typeof |\(typeof |\(\["\w+", )/.test(klass) ? klass : [];
  });
}

function scopeLine(
  info: ClassInfo,
  name: string,
  params: readonly string[],
  types: readonly string[] = [],
  returned?: string,
): RenderedLine {
  const result = (relation: string): string => {
    if (returned === undefined) return relation;
    const lastOf = (klass: string): string =>
      /^\((?:\["(?=\w)|typeof \S*?(?=\w+ ))(\w+)/.exec(klass)?.[1] ?? klass.split(/[ .]/).at(-1)!;
    const isHeld = (klass: string): boolean => /^[a-z]/.test(lastOf(klass));
    const isOther = (klasses: readonly string[]): string =>
      klasses
        .map((klass) => {
          const isClass = /^(typeof |\()/.test(klass);
          const isSame = isHeld(klass)
            ? `[__P, ${info.name}] extends [${info.name}, __P] ? ${isBaseType(info.name)} : true`
            : "true";
          return `(${isClass ? klass : `{ prototype: ${klass} }`} extends { prototype: infer __P } ? [__Other, __P] extends [__P, __Other] ? ${isSame} : false : false) extends true ? false : `;
        })
        .join("");
    const named = [...returned.matchAll(NAMED_MODEL)].map(([, klass]) => klass);
    const called = [...new Set([...calledClasses(returned), ...named])];
    const known = ["default", "Base", info.name, ...types.map((type) => /^\w*/.exec(type)![0])];
    const others = called.filter((klass) => !known.includes(lastOf(klass)));
    const defaults = called.filter((klass) => lastOf(klass) === "default");
    const isCalled = [
      ...new Set(
        returned.match(
          /typeof [\w$]+(?= extends infer __F \? 0 extends 1 & __F \? any : \(__F extends \((\.\.\.args: any)?\) => infer)/g,
        ),
      ),
    ]
      .map(
        (fn) =>
          `([unknown] extends [ReturnType<${fn}>] ? false : [__Return] extends [ReturnType<${fn}>] ? true : false) extends true ? false : `,
      )
      .join("");
    const isOwn = `0 extends 1 & __Other ? true : ${isOther(others)}[__Other, ${info.name}] extends [${info.name}, __Other] ? true : ${isOther(defaults)}${isCalled}${isBaseType("__Other")}`;
    const isOwnRelation = `__Return extends ${AR_IMPORT}.Relation<any, any, any> ? InstanceType<__Return["model"]> extends infer __Other ? ${isOwn} : never : false`;
    return `(${returned}) extends infer __Return ? [unknown] extends [__Return] ? any : __Return extends null | undefined | void | false | 0 | "" ? ${relation} : (${isOwnRelation}) extends true ? ${relation} : __Return : never`;
  };
  const memberName = renderDeclaredMemberName(name);
  const klass = `<${[`__Class extends { prototype: ${AR_BASE} }`, ...types].join(", ")}>(${["this: __Class", ...params].join(", ")}): ${result(`${AR_IMPORT}.Relation<__Class["prototype"]>`)}`;
  const model = `InstanceType<__Relation["model"]>`;
  const isA = `${info.name} | { _retypes(): ${info.name} }`;
  const relation = `<${[`__Relation extends { _take?: ${isA} | null; model: abstract new (...args: any[]) => ${info.name} | (${AR_BASE} & { _retypes(): ${info.name} }) }`, ...types].join(", ")}>(${["this: __Relation", ...params].join(", ")})`;
  return {
    ...line(`declare static ${memberName}: { ${klass}; ${klass} };`, name, true),
    relationScope: `${memberName}${relation}: ${result(`${AR_IMPORT}.Relation<Extract<__Relation["_take"], ${model}>, false, ${model}>`)};`,
  };
}

function renderEnum(info: ClassInfo, call: EnumCall): RenderedLine[] {
  const out: RenderedLine[] = [];
  const { prefix, suffix } = readPrefixSuffix(call.options, call.attr);
  const valueMethodNames: string[] = [];
  for (const label of call.values) {
    const valueMethodName = `${prefix}${label}${suffix}`;
    valueMethodNames.push(valueMethodName);
    out.push(...renderEnumMethods(info, valueMethodName));

    const methodFriendlyLabel = label.replace(/[^\w\x80-\uffff]+/g, "_");
    const valueMethodAlias = `${prefix}${methodFriendlyLabel}${suffix}`;

    if (valueMethodAlias !== valueMethodName && !valueMethodNames.includes(valueMethodAlias)) {
      valueMethodNames.push(valueMethodAlias);
      out.push(...renderEnumMethods(info, valueMethodAlias));
    }
  }
  return out;
}

function renderEnumMethods(info: ClassInfo, valueMethodName: string): RenderedLine[] {
  const scopeName = camelize(valueMethodName, false);
  const predicate = `is${pascal(valueMethodName)}`;
  const bang = `${scopeName}Bang`;
  const notScope = `not${pascal(valueMethodName)}`;
  return [
    line(`declare ${renderDeclaredMemberName(predicate)}: () => boolean;`, predicate, false),
    line(
      `declare ${renderDeclaredMemberName(bang)}: () => Promise<true | undefined>;`,
      bang,
      false,
    ),
    scopeLine(info, scopeName, []),
    scopeLine(info, notScope, []),
  ];
}

function readPrefixSuffix(
  options: Record<string, string>,
  attr: string,
): { prefix: string; suffix: string } {
  return {
    prefix: readAffix(options["prefix"], attr, "prefix"),
    suffix: readAffix(options["suffix"], attr, "suffix"),
  };
}

function readAffix(raw: string | undefined, attr: string, side: "prefix" | "suffix"): string {
  if (!raw || raw === "false") return "";
  const value = raw === "true" ? attr : stripQuotes(raw);
  return side === "prefix" ? `${value}_` : `_${value}`;
}

function resolveTarget(
  info: ClassInfo,
  call: AssociationCall,
  aliases?: ReadonlyMap<string, string>,
  targets?: ReadonlyMap<string, string>,
  isKnownTarget?: (name: string) => boolean,
): string {
  const override = targets?.get(`${info.name}#${call.name}`);
  if (override) return override;
  const target = resolveAssociationTarget(call);
  const resolved = aliases?.get(target) ?? target;
  if (isKnownTarget && !isKnownTarget(resolved)) return AR_BASE;
  return resolved;
}

function pascal(s: string): string {
  return camelize(s);
}

function line(body: string, declaredName: string, isStatic: boolean): RenderedLine {
  return {
    text: `${INDENT}${body}`,
    declaredName,
    isStatic,
    skipIfPresent: true,
  };
}

function attributeLine(
  memberName: string,
  readerType: string,
  declaredName: string,
  writerType?: string,
): RenderedLine {
  return {
    ...line(`declare ${memberName}: ${readerType};`, declaredName, false),
    attribute: { memberName, readerType, writerType, attributeMethods: true },
  };
}

function memberPresent(info: ClassInfo, l: RenderedLine): boolean {
  const set = l.isStatic ? info.existingStaticMembers : info.existingMembers;
  return set.has(l.declaredName);
}
