import * as ts from "./ts-ast.js";
import { camelized } from "@blazetrails/ruby-compat/object";
import { camelize, pluralize, singularize, tableize, underscore } from "@blazetrails/activesupport";
import { AR_BASE, resolveAssociationTarget, stripQuotes } from "./resolve-target.js";
import {
  ANY_STATE_MACHINE,
  SUPERCLASS,
  type ClassInfo,
  type RuntimeCall,
  type AssociationCall,
  type AttachedCall,
  type RichTextCall,
  type SecurePasswordCall,
  type SecureTokenCall,
  type DelegatedTypeCall,
  type NestedAttributesCall,
  type AttributeCall,
  type ScopeCall,
  type EnumCall,
  type AliasAttributeCall,
  type StateMachineCall,
  type AasmCall,
  SCOPE_RELATION,
} from "./walker.js";
import {
  ownStateMachines,
  type InheritedStateMachines,
  type SkippingAncestor,
} from "./state-machines.js";
import { tsTypeFor, writerTsTypeFor } from "./type-registry.js";

const INDENT = "  ";

const AR_IMPORT = `import("@blazetrails/activerecord")`;
const AS_IMPORT = `import("@blazetrails/activestorage")`;
export const STATE_MACHINE_METHODS = "__TrailsStateMachineMethods";
const SM_IMPORT = `import("@blazetrails/state-machines")`;
export const AASM_METHODS = "__TrailsAASMMethods";
const AASM_IMPORT = `import("@blazetrails/aasm")`;
const RICH_TEXT = `import("@blazetrails/actiontext/rich-text.js").RichText`;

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
  inheritedStateMachines?: InheritedStateMachines;
  superNameOf?: ReadonlyMap<string, string>;
  superName?: string;
  composedOfColumns?: ReadonlyMap<string, ReadonlySet<string>>;
  isKnownTarget?: (name: string, host: ClassInfo) => boolean;
  mergeAttributeInterface?: boolean;
  timeZoneAwareAttributes?: boolean;
}

export interface SynthesizedDeclares {
  classLines: string[];
  interfaceLines: string[];
  heritage: string[];
  relationScopeLines: string[];
  classMethodLines: string[];
}

export function synthesizeDeclares(
  info: ClassInfo,
  opts: SynthesizeOptions = {},
): SynthesizedDeclares {
  const out: string[] = [];
  const interfaceLines: string[] = [];
  const relationScopeLines: string[] = [];
  const mergeAttributeInterface = opts.mergeAttributeInterface ?? true;
  const enumKeys = enumKeyUnions(info);
  const machines = stateMachinesOf(info, opts.inheritedStateMachines);
  const namedStates = new Set(
    machines
      .filter((m) => !m.unread)
      .filter((m) => m.states.length === 0 || m.states.some((s) => !m.valuedStates.includes(s)))
      .map((m) => m.attribute ?? m.name),
  );
  const attributeTypes = new Map<string, NonNullable<RenderedLine["attribute"]>>();
  const declaredNames = new Set(info.existingMembers);
  const inheritedStaticNames = new Set(opts.inheritedStateMachines?.staticMembers);
  const declaredStaticNames = new Set([...info.existingStaticMembers, ...inheritedStaticNames]);
  const emit = (l: RenderedLine): void => {
    (l.isStatic ? declaredStaticNames : declaredNames).add(l.declaredName);
    if (l.attribute?.attributeMethods && info.serializedColumns.has(l.declaredName)) {
      l = attributeLine(l.attribute.memberName, "unknown", l.declaredName);
    }
    const keys = l.attribute?.attributeMethods && enumKeys.get(l.declaredName);
    if (keys) l = enumAttributeLine(l, keys);
    else if (
      namedStates.has(l.declaredName) &&
      /^(number|bigint)\b/.test(l.attribute?.readerType ?? "")
    ) {
      const { memberName } = l.attribute!;
      l = attributeLine(memberName, "string | null", l.declaredName, "string | number | null");
    }
    if (l.attribute) attributeTypes.set(l.declaredName, l.attribute);
    if (mergeAttributeInterface && l.attribute) {
      interfaceLines.push(
        `${INDENT}get ${l.attribute.memberName}(): ${l.attribute.readerType};`,
        `${INDENT}set ${l.attribute.memberName}(value: ${l.attribute.writerType ?? "unknown"});`,
      );
    } else {
      out.push(l.text);
    }
    if (!l.attribute?.attributeMethods) return;
    for (const [name, signature] of attributeMethodFamily(l.declaredName, l.attribute.readerType)) {
      if (info.existingMembers.has(name)) continue;
      declaredNames.add(name);
      const member = renderDeclaredMemberName(name);
      if (mergeAttributeInterface) interfaceLines.push(`${INDENT}${member}${signature};`);
      else out.push(`${INDENT}declare ${member}: ${signature.replace(/\): /, ") => ")};`);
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
  for (const call of info.calls) {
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
    for (const line of renderCall(
      info,
      call,
      aliases,
      targets,
      opts.attributesNullable ?? false,
      isKnownTarget,
      (name) => createTimeZoneConversionAttribute(name, info, opts),
      opts.schemaColumnsByTable,
    )) {
      generateRelationMethod(line);
      const emitted = line.isStatic ? declaredStaticNames : synthesizedInstanceNames;
      if (emitted.has(line.declaredName)) continue;
      if (!line.skipIfPresent || !memberPresent(info, line)) {
        emit(line);
        if (!line.isStatic) synthesizedInstanceNames.add(line.declaredName);
      }
    }
  }
  for (const machine of machines) {
    for (const line of renderStateMachineClassMethods(info, machine, opts.superName)) {
      if (!inheritedStaticNames.has(line.declaredName)) generateRelationMethod(line);
      if (!declaredStaticNames.has(line.declaredName)) emit(line);
    }
  }
  const aasmMachines = aasmMachinesOf(info, opts.inheritedStateMachines?.aasm);
  for (const line of aasmMachines.flatMap((machine) => renderAasmClassMethods(info, machine))) {
    if (!inheritedStaticNames.has(line.declaredName)) generateRelationMethod(line);
    if (!declaredStaticNames.has(line.declaredName)) emit(line);
  }
  for (const line of renderSchemaColumnDeclares(info, synthesizedInstanceNames, opts)) {
    emit(line);
  }
  const columns = Object.keys(opts.schemaColumnsByTable?.[tableNameFor(info)] ?? {}).sort();
  if (columns.length > 0) {
    const names = `readonly _schemaColumns?: ${literalUnion(columns)} | (string & {});`;
    if (mergeAttributeInterface) interfaceLines.push(`${INDENT}${names}`);
    else out.push(`${INDENT}declare ${names}`);
  }
  const pendingAliases = info.calls.filter(
    (c): c is AliasAttributeCall => c.kind === "aliasAttribute",
  );
  for (let progressed = true; progressed;) {
    progressed = false;
    for (const call of pendingAliases) {
      if (info.existingMembers.has(call.name) || synthesizedInstanceNames.has(call.name)) continue;
      const target = attributeTypes.get(call.target);
      const readerType = target?.readerType ?? info.existingMemberTypes.get(call.target);
      if (!readerType) continue;
      const memberName = renderDeclaredMemberName(call.name);
      emit({
        ...attributeLine(memberName, readerType, call.name),
        attribute: {
          memberName,
          readerType,
          writerType: target?.writerType,
          attributeMethods: true,
        },
      });
      synthesizedInstanceNames.add(call.name);
      progressed = true;
    }
  }
  if (!info.existingMembers.has("constructor")) {
    const type = constructorType(info, opts.superName);
    if (mergeAttributeInterface) interfaceLines.push(`${INDENT}constructor: ${type};`);
    else out.push(`${INDENT}declare ["constructor"]: ${type};`);
  }
  const generated = machines.filter(
    (m) =>
      !m.unread &&
      m.ownStates.length + m.ownEvents.length > 0 &&
      ![m.name, ANY_STATE_MACHINE].some((name) => info.existingStateMachines.has(name)),
  );
  const heritage = generated.map((m) => stateMachineHeritage(m, declaredNames, opts.superName));
  for (const machine of generated) {
    interfaceLines.push(...stateMachineParameterLines(machine, declaredNames, opts.superName));
  }
  if (!info.hasAasmMethods) {
    for (const machine of aasmMachines) {
      if (machine.states.length + machine.events.length === 0) continue;
      heritage.push(omitting(aasmMethodsType(machine), declaredNames, opts.superName));
    }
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
  return { classLines: out, interfaceLines, heritage, relationScopeLines, classMethodLines };
}

function constructorType(info: ClassInfo, superName = AR_BASE): string {
  const isAbstract = info.classDecl.modifiers?.some(
    (m) => m.kind === ts.SyntaxKind.AbstractKeyword,
  );
  if (!isAbstract) return `typeof ${info.name}`;
  return `(new (attributes?: any, block?: any) => ${info.name}) & Omit<typeof ${info.name}, never> & ${superName}["constructor"]`;
}

interface DeclaredStateMachine extends StateMachineCall {
  name: string;
  isOwn: boolean;
  ownStates: string[];
  ownEvents: string[];
}

function stateMachinesOf(
  info: ClassInfo,
  inherited: InheritedStateMachines | undefined,
): DeclaredStateMachine[] {
  const union = (a: readonly string[] = [], b: readonly string[] = []): string[] => [
    ...new Set([...a, ...b]),
  ];
  const machines = new Map<string, DeclaredStateMachine>();
  const open = (call: StateMachineCall, own?: StateMachineCall): void => {
    const name = call.name ?? [...machines.keys()][0] ?? "state";
    const machine = machines.get(name);
    machines.set(name, {
      ...(machine ?? call),
      name,
      isOwn: own !== undefined,
      states: union(machine?.states, call.states),
      events: union(machine?.events, call.events),
      valuedStates: union(machine?.valuedStates, call.valuedStates),
      ownStates: union(machine?.ownStates, own?.states),
      ownEvents: union(machine?.ownEvents, own?.events),
    });
  };
  for (const call of inherited?.machines ?? []) open(call);
  for (const call of ownStateMachines(info)) open(call, call);
  return [...machines.values()];
}

function literalUnion(names: readonly string[]): string {
  return names.map((name) => JSON.stringify(name)).join(" | ") || "never";
}

function stateMachineMethodsType(machine: DeclaredStateMachine): string {
  const shape = [
    ...(machine.name === "state" ? [] : [`name: ${JSON.stringify(machine.name)}`]),
    ...(["attribute", "namespace", "action"] as const).flatMap((key) =>
      machine[key] === undefined ? [] : [`${key}: ${JSON.stringify(machine[key])}`],
    ),
    `state: ${literalUnion(machine.ownStates)}`,
    `event: ${literalUnion(machine.ownEvents)}`,
  ].join("; ");
  return `${STATE_MACHINE_METHODS}<{ ${shape} }>`;
}

function stateMachineHeritage(
  machine: DeclaredStateMachine,
  declaredNames: ReadonlySet<string>,
  superName: string | undefined,
): string {
  return omitting(stateMachineMethodsType(machine), declaredNames, superName);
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

function aasmMachinesOf(info: ClassInfo, inherited: readonly AasmCall[] = []): AasmCall[] {
  const machines = new Map<string, AasmCall>();
  const settings = new Map<string, Pick<AasmCall, "namespace" | "createScopes" | "unread">>();
  const configure = (call: AasmCall): void => {
    const above = settings.get(call.name);
    settings.set(call.name, {
      namespace: call.namespace ?? above?.namespace,
      createScopes: call.createScopes && above?.createScopes !== false,
      unread: call.unread || above?.unread === true,
    });
  };
  for (const call of inherited) configure(call);
  for (const call of info.calls) {
    if (call.kind !== "aasm") continue;
    configure(call);
    const own = machines.get(call.name);
    machines.set(call.name, {
      ...call,
      ...settings.get(call.name)!,
      states: [...new Set([...(own?.states ?? []), ...call.states])],
      events: [...new Set([...(own?.events ?? []), ...call.events])],
    });
  }
  return [...machines.values()].filter((machine) => !machine.unread);
}

function aasmMethodsType(machine: AasmCall): string {
  const shape = [
    ...(machine.namespace === undefined ? [] : [`namespace: ${JSON.stringify(machine.namespace)}`]),
    `state: ${literalUnion(machine.states)}`,
    `event: ${literalUnion(machine.events)}`,
  ].join("; ");
  return `${AASM_METHODS}<{ ${shape} }>`;
}

function stateMachineParameterLines(
  machine: DeclaredStateMachine,
  declaredNames: ReadonlySet<string>,
  superName: string | undefined,
): string[] {
  if (superName === undefined) return [];
  const name = camelized(machine.name);
  const capitalized = name.charAt(0).toUpperCase() + name.slice(1);
  const inherited = (method: string): string =>
    parameterName(`InstanceType<typeof ${superName}>`, method);
  const predicate = `is${capitalized}`;
  const fire = `fire${capitalized}Event`;
  const lines = {
    [predicate]: `(state: ${inherited(predicate)} | ${literalUnion(machine.ownStates)} | null) => boolean`,
    [fire]: `(event: ${inherited(fire)} | ${literalUnion(machine.ownEvents)}, ...args: unknown[]) => ReturnType<${stateMachineMethodsType(machine)}["${fire}"]>`,
  };
  return Object.entries(lines).flatMap(([method, type]) =>
    declaredNames.has(method) ? [] : [`${INDENT}${method}: ${type};`],
  );
}

function parameterName(type: string, method: string): string {
  return `(${type} extends { ${method}: (name: infer N, ...args: never[]) => unknown } ? N : never)`;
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

function enumKeyUnions(info: ClassInfo): Map<string, { keys: string; values: string }> {
  const out = new Map<string, { keys: string; values: string }>();
  for (const call of info.calls) {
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
): RenderedLine[] {
  const map = opts.schemaColumnsByTable;
  if (!map) return [];
  const cols = map[tableNameFor(info)];
  if (!cols) return [];
  const out: RenderedLine[] = [];
  const entries = Object.entries(cols).sort(([a], [b]) => a.localeCompare(b));
  const composedCols = opts.composedOfColumns?.get(info.name);
  const pkTypes = Object.values(cols)
    .filter(
      (value): value is Extract<SchemaColumnValue, object> & { primaryKey: number } =>
        typeof value !== "string" && value.primaryKey !== undefined,
    )
    .sort((a, b) => a.primaryKey - b.primaryKey)
    .map((value) => primaryKeyTsType(value.type));
  if (
    pkTypes.length > 0 &&
    !synthesizedInstanceNames.has("id") &&
    !info.existingMembers.has("id")
  ) {
    out.push(
      line(
        `declare id: ${pkTypes.length === 1 ? pkTypes[0] : `[${pkTypes.join(", ")}]`};`,
        "id",
        false,
      ),
    );
  }
  for (const [col, value] of entries) {
    if (synthesizedInstanceNames.has(col)) continue;
    if (info.existingMembers.has(col)) continue;
    if (opts.ancestors?.some((ancestor) => ancestor.existingMembers.has(col))) continue;
    if (col === "id") continue;
    if (composedCols?.has(col)) continue;
    if (info.skipSchemaColumns.has(col)) continue;
    const trailsType = typeof value === "string" ? value : value.type;
    const keyLike = isForeignKeyColumn(col, value) || isDefaultTypedPrimaryKey(value);
    const tsType = keyLike
      ? `${AR_IMPORT}.PrimaryKeyValue`
      : renderSchemaValueType(value, createTimeZoneConversionAttribute(col, info, opts));
    const writerType = keyLike ? tsType : writerTsTypeFor(trailsType, tsType);
    out.push(attributeLine(renderDeclaredMemberName(col), tsType, col, writerType));
  }
  return out;
}

function createTimeZoneConversionAttribute(
  name: string,
  info: ClassInfo,
  opts: SynthesizeOptions,
): boolean | undefined {
  if (!opts.timeZoneAwareAttributes) return opts.timeZoneAwareAttributes;
  const elsewhere = opts.inheritedStateMachines?.skipTimeZoneConversionForAttributes;
  const skipped = skipTimeZoneConversionForAttributes([
    elsewhere ? { name: info.name, skipTimeZoneConversionForAttributes: elsewhere } : info,
    ...(opts.inheritedStateMachines?.ancestors ?? []),
  ]);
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
  return type === "integer" || type === "bigint" || type === "big_integer"
    ? "number"
    : tsTypeFor(type);
}

export function defaultTableName(className: string, prefix = ""): string {
  return `${prefix}${pluralize(underscore(className))}`;
}

export function tableNameFor(info: ClassInfo): string {
  return info.tableName ?? defaultTableName(info.name, info.tableNamePrefix);
}

function isForeignKeyColumn(col: string, value: SchemaColumnValue): boolean {
  if (col === "id" || !col.endsWith("_id")) return false;
  const type = typeof value === "string" ? value : value.type;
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
}

function renderCall(
  info: ClassInfo,
  call: RuntimeCall,
  aliases: ReadonlyMap<string, string> | undefined,
  targets: ReadonlyMap<string, string> | undefined,
  attributesNullable: boolean,
  isKnownTarget: ((name: string) => boolean) | undefined,
  timeZoneAware: (name: string) => boolean | undefined,
  schema?: SynthesizeOptions["schemaColumnsByTable"],
): RenderedLine[] {
  switch (call.kind) {
    case "attribute":
      return renderAttribute(call, attributesNullable, timeZoneAware(call.name));
    case "hasMany":
    case "hasAndBelongsToMany":
      return renderCollectionAssoc(info, call, aliases, targets, isKnownTarget);
    case "belongsTo":
    case "hasOne":
      return renderSingularAssoc(info, call, aliases, targets, isKnownTarget, schema);
    case "hasOneAttached":
    case "hasManyAttached":
      return renderAttached(info, call);
    case "hasRichText":
      return renderRichText(info, call);
    case "hasSecurePassword":
      return renderSecurePassword(info, call);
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
    case "stateMachine":
      return renderStateMachine(info, call);
    case "aasm":
      if (info.calls.find((c) => c.kind === "aasm") !== call) return [];
      return [line(`declare static aasm: ${AASM_IMPORT}.AASMClass["aasm"];`, "aasm", true)];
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

function renderAasmClassMethods(info: ClassInfo, machine: AasmCall): RenderedLine[] {
  return machine.states.flatMap((state) => {
    const { namespace } = machine;
    const names = namespace === undefined ? [state] : [`${namespace}_${state}`, state];
    const constant = `STATE_${names[0].toUpperCase()}`;
    const scopes = names
      .map((name) => camelized(name))
      .filter((name) => machine.createScopes && !CLASS_METHODS.has(name));
    return [
      line(
        `declare static readonly ${renderDeclaredMemberName(constant)}: ${JSON.stringify(state)};`,
        constant,
        true,
      ),
      ...scopes.map((name) => scopeLine(info, name, [])),
    ];
  });
}

function renderStateMachine(info: ClassInfo, call: StateMachineCall): RenderedLine[] {
  if (info.calls.find((c) => c.kind === "stateMachine" && c.onThis) !== call) return [];
  const type = `${SM_IMPORT}.StateMachineClassMethods<{ state: string; event: string }>`;
  return [line(`declare static stateMachine: ${type}["stateMachine"];`, "stateMachine", true)];
}

function renderStateMachineClassMethods(
  info: ClassInfo,
  machine: DeclaredStateMachine,
  superName: string | undefined,
): RenderedLine[] {
  const written = [machine.name, ANY_STATE_MACHINE].some((n) => info.existingStateMachines.has(n));
  if (!machine.isOwn || machine.name === ANY_STATE_MACHINE) return [];
  if (!written && machine.ownStates.length + machine.ownEvents.length === 0) return [];
  const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
  const humanState = `human${capitalize(camelized(`${machine.name}_name`))}`;
  const humanEvent = `human${capitalize(camelized(`${machine.name}_event_name`))}`;
  const names = (instanceMethod: string, classMethod: string, own: readonly string[]): string =>
    `Extract<${[
      ...(written ? [parameterName(info.name, instanceMethod)] : []),
      ...(superName === undefined ? [] : [parameterName(`typeof ${superName}`, classMethod)]),
      literalUnion(own),
    ].join(" | ")}, string>`;
  const name = capitalize(camelized(machine.name));
  const state = names(`is${name}`, humanState, machine.ownStates);
  const event = names(`fire${name}Event`, humanEvent, machine.ownEvents);
  const shape = `{ name: ${JSON.stringify(machine.name)}; state: ${state}; event: ${event} }`;
  const type = `${SM_IMPORT}.StateMachineClassMethods<${shape}>`;
  const plural = machine.plural ?? pluralize(machine.name);
  const suffixes = new Set([machine.name, ...(plural === false ? [] : [plural])]);
  return [
    ...[humanState, humanEvent].map((method) =>
      line(`declare static ${method}: ${type}["${method}"];`, method, true),
    ),
    ...(machine.scopes ? ["with", "without"] : []).flatMap((kind) =>
      [...suffixes].map((suffix) =>
        scopeLine(info, camelized(`${kind}_${suffix}`), [`...states: (${state} | ${state}[])[]`]),
      ),
    ),
  ];
}

function renderAttribute(
  call: AttributeCall,
  nullable: boolean,
  timeZoneAware: boolean | undefined,
): RenderedLine[] {
  if (call.name === "id") return [];
  const memberName = renderDeclaredMemberName(call.name);
  if (isForeignKeyColumn(call.name, call.trailsType)) {
    const pk = `${AR_IMPORT}.PrimaryKeyValue`;
    return [attributeLine(memberName, pk, call.name, pk)];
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
  schema?: SynthesizeOptions["schemaColumnsByTable"],
): RenderedLine[] {
  const polymorphic = call.options["polymorphic"] === "true";
  const target = polymorphic ? AR_BASE : resolveTarget(info, call, aliases, targets, isKnownTarget);
  const memberName = renderDeclaredMemberName(call.name);
  const read =
    !polymorphic && isRequiredForeignKey(info, call, schema) ? target : `${target} | null`;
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

function isRequiredForeignKey(
  info: ClassInfo,
  call: AssociationCall,
  schema?: SynthesizeOptions["schemaColumnsByTable"],
): boolean {
  if (call.kind !== "belongsTo" || !schema) return false;
  const explicit = call.options["foreignKey"];
  const fk =
    explicit === undefined ? `${underscore(call.name)}_id` : /^["'`](.*)["'`]$/.exec(explicit)?.[1];
  if (fk === undefined) return false;
  const value = schema[tableNameFor(info)]?.[fk];
  return value !== undefined && typeof value !== "string" && value.null === false;
}

function renderRichText(info: ClassInfo, call: RichTextCall): RenderedLine[] {
  const suffix = camelize(call.name);
  const associationName = `richText${suffix}`;
  return [
    line(`declare ${renderDeclaredMemberName(call.name)}: ${RICH_TEXT};`, call.name, false),
    line(`declare is${suffix}: () => Promise<boolean>;`, `is${suffix}`, false),
    line(`declare set${suffix}: (body: unknown) => Promise<void>;`, `set${suffix}`, false),
    line(
      `declare ${associationName}: ${notLoaded(`${RICH_TEXT} | null`, `.with${camelize(associationName)}()`, info.name, associationName)};`,
      associationName,
      false,
    ),
    scopeLine(info, `with${camelize(associationName)}`, []),
    scopeLine(info, `with${camelize(associationName)}AndEmbeds`, []),
  ];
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

function renderSecurePassword(info: ClassInfo, call: SecurePasswordCall): RenderedLine[] {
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
  return [
    ...lines,
    methodLine(`${attribute}ResetToken`, "string"),
    methodLine(
      `${attribute}ResetTokenExpiresIn`,
      call.resetToken === "byDefault" ? DURATION : `${DURATION} | number | undefined`,
    ),
    methodLine(find, `(token: unknown) => Promise<${info.name} | null>`, true),
    methodLine(`${find}Bang`, `(token: unknown) => Promise<${info.name}>`, true),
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
  const association: AssociationCall = {
    kind: "belongsTo",
    name: role,
    options: { polymorphic: "true" },
  };
  return [
    ...renderSingularAssoc(info, association),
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
          : [
              methodLine(
                camelize(`${singular}_${primaryKey}`, false),
                `${AR_IMPORT}.PrimaryKeyValue | null`,
              ),
            ]),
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

function renderAttached(info: ClassInfo, call: AttachedCall): RenderedLine[] {
  const memberName = renderDeclaredMemberName(call.name);
  const one = call.kind === "hasOneAttached";
  const suffix = camelize(call.name);
  const assoc = (record: string): string =>
    one
      ? notLoaded(
          `${AS_IMPORT}.${record} | null`,
          record === "Blob" ? `.includes('${call.name}Blob')` : `.withAttached${suffix}()`,
          info.name,
          `${call.name}${record}`,
        )
      : `${AR_IMPORT}.AssociationProxy<${AS_IMPORT}.${record}>`;
  const plural = one ? "" : "s";
  const lines: RenderedLine[] = [];
  if (info.calls.find((c) => c.kind === call.kind) === call) {
    lines.push(
      line(
        `declare static ${call.kind}: typeof ${AS_IMPORT}.Model.ClassMethods.${call.kind};`,
        call.kind,
        true,
      ),
    );
  }
  lines.push(
    line(`declare ${memberName}: ${AS_IMPORT}.${one ? "One" : "Many"};`, call.name, false),
    line(`declare set${suffix}: (attachable: unknown) => Promise<void>;`, `set${suffix}`, false),
    line(
      `declare ${call.name}Attachment${plural}: ${assoc("Attachment")};`,
      `${call.name}Attachment${plural}`,
      false,
    ),
    line(
      `declare ${call.name}Blob${plural}: ${assoc("Blob")};`,
      `${call.name}Blob${plural}`,
      false,
    ),
    scopeLine(info, `withAttached${suffix}`, []),
  );
  return lines;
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
      !text.includes("; (") &&
      membersOf(text).every((name) => QUERY_METHODS.test(name));
    if (!isRead || (isPlain && !call.isAsync)) return undefined;
    const holder = new RegExp(`${SCOPE_RELATION}(?: extends \\{ "([^"]+)":)?`, "g");
    return text.replace(holder, (found, name: string | undefined) => {
      const isOwn = name && info.existingStaticMembers.has(name) && !CLASS_METHODS.has(name);
      const type = isOwn ? `(typeof ${info.name})` : `${AR_IMPORT}.Relation<${info.name}>`;
      return found.replace(SCOPE_RELATION, type);
    });
  };
  const types = (call.returns ?? []).map((returned) => {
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
  let record = info.name;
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

function scopeLine(
  info: ClassInfo,
  name: string,
  params: readonly string[],
  types: readonly string[] = [],
  returned?: string,
): RenderedLine {
  const result = (relation: string): string =>
    returned === undefined
      ? relation
      : `(${returned}) extends infer __Return ? [unknown] extends [__Return] ? ${relation} : __Return extends null | undefined | void | false | 0 | "" | ${AR_IMPORT}.Relation<any, any, any> ? ${relation} : __Return : never`;
  const memberName = renderDeclaredMemberName(name);
  const klass = `<${[`__Class extends { prototype: ${AR_BASE} }`, ...types].join(", ")}>(${["this: __Class", ...params].join(", ")}): ${result(`${AR_IMPORT}.Relation<__Class["prototype"]>`)}`;
  const model = `InstanceType<__Relation["model"]>`;
  const relation = `<${[`__Relation extends { _take?: ${info.name} | null; model: abstract new (...args: any[]) => ${info.name} }`, ...types].join(", ")}>(${["this: __Relation", ...params].join(", ")})`;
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
