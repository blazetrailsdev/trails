import ts from "typescript-5";
import { createVirtualizedProgram, type TscPlugin } from "@blazetrails/tsc-core";
import { modelsPlugins } from "../models-plugins.js";
import {
  SchemaGenerator,
  createFormatter,
  createParser,
  DEFAULT_CONFIG,
  type CompletedConfig,
  type Schema,
} from "ts-json-schema-generator";
import { camelize } from "@blazetrails/activesupport";
import { statusCode as rackStatusCode } from "@blazetrails/rack";
import { getFs, getPath, rbFLoad, TopLevel } from "@blazetrails/ruby-compat";
import { openapiClient } from "./openapi-client.js";

export interface OpenapiRoute {
  verb: string;
  path: string;
  reqs: string;
}

export interface OpenapiResult {
  document: Record<string, unknown>;
  output?: string;
  warnings: string[];
  changes?: string[];
}

interface Body {
  alias: string;
  text: string;
  component?: string;
  array?: boolean;
  type?: ts.Type;
}

interface Render {
  type: ts.Type;
  node: ts.Node;
}

interface Pending {
  target: Record<string, unknown>;
  key: string;
  wrap: (schema: unknown) => unknown;
  aliases: Body[];
  where: string;
}

const PRINT = ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseFullyQualifiedType;
const SCOPED = ts.TypeFormatFlags.NoTruncation;
const ALIAS = "TrailsOpenapi";
const INVALID = "invalid";
const QUERY_VERBS = new Set(["GET", "HEAD", "DELETE"]);
const PARAMS_READS = new Set(["get", "fetch", "has", "hasKey", "isKey", "include", "require"]);
const LOOKUPS = new Set(["find", "findBy", "findByBang"]);

const IMPORT_TYPE =
  /import\("(?![^"]*\.json")((?:\.{0,2}\/|[A-Za-z]:\/)[^"]+?)(?:\.[cm]?[jt]s)?"(?:, \{[^)]*\})?\)/g;
const OPTIONAL = /\([^()]*\)/;
const UNTYPED = new Set(["unknown", "any", "Record<string, unknown>", "Record<string, any>"]);

export class OpenapiFormatter {
  readonly routes: OpenapiRoute[] = [];

  header(): void {}
  sectionTitle(): void {}
  noRoutes(): void {}
  section(routes: OpenapiRoute[]): void {
    this.routes.push(...routes);
  }
  result(): OpenapiRoute[] {
    return this.routes;
  }
}

export function openapiDocument(
  program: ts.Program,
  routes: readonly OpenapiRoute[],
  info: { title: string; version: string } = { title: "API", version: "1.0.0" },
  plugins: readonly TscPlugin[] = [],
): OpenapiResult {
  const checker = program.getTypeChecker();
  const warnings: string[] = [];
  const pending: Pending[] = [];
  const sources: { file: ts.SourceFile; text: string }[] = [];
  const paths: Record<string, Record<string, unknown>> = {};
  const components = new Map<string, { alias: string; type: ts.Type; key: string }>();
  const named = new Map<ts.Type, string>();
  const print = (type: ts.Type, node: ts.Node, depth = 0): string => {
    const body = settled(checker, type);
    if (!shaped(checker, body)) return checker.typeToString(body, node, SCOPED);
    if (depth > 8) return "unknown";
    const inner = (member: ts.Type): string => print(member, node, depth + 1);
    if (checker.isArrayType(body)) {
      return `(${inner(checker.getTypeArguments(body as ts.TypeReference)[0])})[]`;
    }
    if (body.isUnion()) {
      const nullish = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
      return [...body.types]
        .sort((a, b) => (a.flags & nullish ? 1 : 0) - (b.flags & nullish ? 1 : 0))
        .map(inner)
        .join(" | ");
    }
    if (body.isIntersection()) return `(${body.types.map(inner).join(" & ")})`;
    const members = checker.getPropertiesOfType(body).map((prop) => {
      const optional = prop.flags & ts.SymbolFlags.Optional ? "?" : "";
      return `${JSON.stringify(prop.name)}${optional}: ${inner(checker.getTypeOfSymbol(prop))}`;
    });
    for (const info of checker.getIndexInfosOfType(body)) {
      members.push(`[key: ${checker.typeToString(info.keyType)}]: ${inner(info.type)}`);
    }
    return `{ ${members.join("; ")} }`;
  };
  const source = (text: string, node: ts.Node): string => {
    const alias = `${ALIAS}${sources.length}`;
    sources.push({
      file: node.getSourceFile(),
      text: `export type ${alias} = ${text.replace(IMPORT_TYPE, 'import("$1.js")')};`,
    });
    return alias;
  };
  const component = (model: { name: string; type: ts.Type }, node: ts.Node): string => {
    const key = checker.typeToString(model.type, undefined, PRINT);
    let name = model.name;
    while (components.has(name) && components.get(name)!.key !== key) {
      name = `${name}_${fnv(key)}`;
    }
    named.set(model.type, name);
    if (!components.has(name)) {
      const aliased = model.type.aliasSymbol !== undefined;
      const at = aliased ? node : (model.type.symbol?.declarations?.[0] ?? node);
      const text =
        aliased && !shaped(checker, model.type)
          ? checker.typeToString(model.type, node, SCOPED | ts.TypeFormatFlags.InTypeAlias)
          : print(model.type, at);
      components.set(name, { alias: source(text, at), type: model.type, key });
      for (const inner of nestedModels(checker, model.type)) component(inner, at);
    }
    return name;
  };
  const body = ({ type, node }: Render, text: string): Body => {
    const model = componentFor(checker, type);
    if (!model) {
      for (const inner of nestedModels(checker, type)) component(inner, node);
      return { alias: source(text, node), text, type };
    }
    const name = component(model, node);
    return { alias: components.get(name)!.alias, text, component: name, array: model.array };
  };

  for (const route of routes) {
    const [endpoint] = route.reqs.split(" ");
    const hash = endpoint.indexOf("#");
    if (hash === -1) continue;
    const controller = endpoint.slice(0, hash);
    const action = endpoint.slice(hash + 1);
    const where = `${camelize(controller)}Controller#${camelize(action, false)}`;
    const method = findAction(program, controller, action);
    const renders = method
      ? findRenders(checker, method, where, warnings)
      : new Map<string, Render[]>();
    const { shape: permitted, keys: bodyKeys } = method
      ? findPermit(checker, method, where, warnings)
      : { shape: undefined, keys: new Set<string>() };
    const responses: Record<string, unknown> = {};
    const op: Record<string, unknown> = { operationId: `${controller}#${action}`, responses };
    const parameters = pathParameters(route.path);
    const reads = method
      ? findReads(checker, method)
      : { params: [], requestHeaders: new Set<string>(), responseHeaders: new Set<string>() };
    const query = new Map<string, { name: string } & Record<string, unknown>>();
    const queried = route.verb.split("|").every((verb) => verb === "" || QUERY_VERBS.has(verb));
    for (const read of reads.params) {
      if (read.key === undefined) {
        warnings.push(`${where}: params key ${read.node.arguments[0]?.getText()} is not a literal`);
        continue;
      }
      const inPath = parameters.find((parameter) => parameter.name === read.key);
      if (inPath) {
        const type = lookupType(checker, read.node);
        if (type !== undefined) inPath.schema = { type };
      } else if (bodyKeys.has(read.key)) {
        continue;
      } else if (queried) {
        const entry = query.get(read.key) ?? {
          name: read.key,
          in: "query",
          required: false,
          schema: { type: readType(checker, read.node) },
        };
        if (read.read === "require") entry.required = true;
        query.set(read.key, entry);
      } else {
        warnings.push(`${where}: params read not documented (${read.key})`);
      }
    }
    parameters.push(...query.values());
    for (const name of reads.requestHeaders) {
      parameters.push({ name, in: "header", required: false, schema: { type: "string" } });
    }
    if (parameters.length > 0) op.parameters = parameters;
    const headers =
      reads.responseHeaders.size === 0
        ? {}
        : {
            headers: Object.fromEntries(
              [...reads.responseHeaders].map((name) => [name, { schema: { type: "string" } }]),
            ),
          };
    if (permitted) {
      const requestBody = { required: true, content: { "application/json": {} } };
      op.requestBody = requestBody;
      pending.push({
        target: requestBody,
        key: "content",
        wrap: (schema) => ({ "application/json": { schema } }),
        aliases: [{ alias: source(permitted, method!), text: permitted }],
        where,
      });
    }
    for (const [status, types] of renders) {
      const aliases: Pending["aliases"] = [];
      for (const render of types) {
        const { type } = render;
        const text = print(type, render.node);
        if (UNTYPED.has(text) || type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) {
          warnings.push(`${where}: json body is untyped (${text})`);
          aliases.length = 0;
          break;
        }
        aliases.push(body(render, text));
      }
      responses[status] = {
        description: status,
        ...headers,
        content: { "application/json": {} },
      };
      if (aliases.length > 0) {
        pending.push({
          target: responses,
          key: status,
          wrap: (schema) => ({
            description: status,
            ...headers,
            content: { "application/json": { schema } },
          }),
          aliases,
          where,
        });
      }
    }
    if (renders.size === 0) responses.default = { description: "default", ...headers };
    for (const verb of route.verb.split("|")) {
      if (verb === "") continue;
      (paths[openapiPath(route.path)] ??= {})[verb.toLowerCase()] = op;
    }
  }

  const document: Record<string, unknown> = { openapi: "3.1.0", info, paths };
  if (pending.length > 0) {
    const schemas = generateSchemas(program, sources, plugins);
    const used: Record<string, unknown> = {};
    const hoist = (rendered: ts.Type | undefined, schema: unknown, depth = 0): unknown => {
      if (!rendered || depth > 8 || schema === null || typeof schema !== "object") return schema;
      const type = settled(checker, rendered);
      const name = depth > 0 ? named.get(type) : undefined;
      if (name !== undefined && schemas[components.get(name)!.alias] !== undefined) {
        use(name);
        return { $ref: `#/components/schemas/${name}` };
      }
      const node = schema as Record<string, unknown>;
      if (type.isUnion()) {
        const arms = type.types.filter(
          (arm) => !(arm.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)),
        );
        if (arms.length !== 1) return schema;
        if (!Array.isArray(node.anyOf)) return hoist(arms[0], schema, depth);
        return {
          ...node,
          anyOf: node.anyOf.map((arm) =>
            (arm as { type?: unknown }).type === "null" ? arm : hoist(arms[0], arm, depth),
          ),
        };
      }
      if (checker.isArrayType(type) && node.items !== undefined) {
        const [element] = checker.getTypeArguments(type as ts.TypeReference);
        return { ...node, items: hoist(element, node.items, depth + 1) };
      }
      if (!(type.flags & ts.TypeFlags.Object)) return schema;
      const [info] = checker.getIndexInfosOfType(type);
      if (
        info &&
        node.additionalProperties !== null &&
        typeof node.additionalProperties === "object"
      ) {
        return {
          ...node,
          additionalProperties: hoist(info.type, node.additionalProperties, depth + 1),
        };
      }
      if (node.properties === undefined) return schema;
      const properties = { ...(node.properties as Record<string, unknown>) };
      for (const prop of checker.getPropertiesOfType(type)) {
        if (!(prop.name in properties)) continue;
        properties[prop.name] = hoist(
          checker.getTypeOfSymbol(prop),
          properties[prop.name],
          depth + 1,
        );
      }
      return { ...node, properties };
    };
    const use = (name: string): void => {
      if (name in used) return;
      const { alias, type } = components.get(name)!;
      used[name] = null;
      used[name] = hoist(type, schemas[alias]);
    };
    for (const { target, key, wrap, aliases, where } of pending) {
      const unnamed = aliases.find(({ alias }) => schemas[alias] === undefined);
      if (unnamed) {
        warnings.push(`${where}: json body type cannot be named (${unnamed.text})`);
        continue;
      }
      const [first, ...rest] = aliases.map(({ alias, component, array, type }) => {
        if (component === undefined) return hoist(type, schemas[alias]);
        use(component);
        const ref = { $ref: `#/components/schemas/${component}` };
        return array ? { type: "array", items: ref } : ref;
      });
      target[key] = wrap(rest.length === 0 ? first : { oneOf: [first, ...rest] });
    }
    if (Object.keys(used).length > 0) document.components = { schemas: used };
  }

  return { document: canonical(document) as Record<string, unknown>, warnings };
}

function settled(checker: ts.TypeChecker, type: ts.Type): ts.Type {
  return checker.getAwaitedType(type) ?? type;
}

function shaped(checker: ts.TypeChecker, type: ts.Type): boolean {
  const body = settled(checker, type);
  if (checker.isArrayType(body)) {
    return shaped(checker, checker.getTypeArguments(body as ts.TypeReference)[0]);
  }
  if (body.isUnionOrIntersection()) return body.types.some((member) => shaped(checker, member));
  if (!(body.flags & ts.TypeFlags.Object)) return false;
  if (body.symbol?.escapedName === ts.InternalSymbolName.Class) return true;
  if (!((body as ts.ObjectType).objectFlags & ts.ObjectFlags.Mapped)) return false;
  const infos = checker.getIndexInfosOfType(body);
  return infos.length === 0 || infos.some((info) => shaped(checker, info.type));
}

function componentFor(
  checker: ts.TypeChecker,
  type: ts.Type,
): { name: string; type: ts.Type; array: boolean } | undefined {
  let array = false;
  if (checker.isArrayType(type)) {
    type = checker.getTypeArguments(type as ts.TypeReference)[0];
    array = true;
  }
  type = settled(checker, type);
  const args = type.aliasTypeArguments ?? [];
  const library = type.aliasSymbol?.declarations?.some(
    (declaration) => declaration.getSourceFile().hasNoDefaultLib,
  );
  if (type.aliasSymbol && args.length > 0 && !library) {
    const model = isModel(args[0]) ? args[0] : args.find(isModel);
    if (!model) return undefined;
    const options = args
      .filter((arg) => arg !== model)
      .map((arg) => checker.typeToString(arg, undefined, SCOPED))
      .join(", ");
    const name = options === "" ? model.symbol.name : `${model.symbol.name}_${fnv(options)}`;
    return { name, type, array };
  }
  return isModel(type) ? { name: type.symbol.name, type, array } : undefined;
}

function nestedModels(
  checker: ts.TypeChecker,
  root: ts.Type,
): { name: string; type: ts.Type; array: boolean }[] {
  const found: { name: string; type: ts.Type; array: boolean }[] = [];
  const seen = new Set<ts.Type>([root]);
  const visit = (type: ts.Type, depth: number): void => {
    if (depth > 8) return;
    const arms = type.isUnion() ? type.types : [type];
    for (const arm of arms) {
      const inner = settled(
        checker,
        checker.isArrayType(arm) ? checker.getTypeArguments(arm as ts.TypeReference)[0] : arm,
      );
      if (seen.has(inner) || !(inner.flags & ts.TypeFlags.Object)) continue;
      seen.add(inner);
      const model = componentFor(checker, inner);
      if (model) {
        found.push(model);
        continue;
      }
      if (inner.symbol?.declarations?.some((d) => d.getSourceFile().isDeclarationFile)) continue;
      for (const prop of checker.getPropertiesOfType(inner)) {
        visit(checker.getTypeOfSymbol(prop), depth + 1);
      }
      for (const info of checker.getIndexInfosOfType(inner)) visit(info.type, depth + 1);
    }
  };
  if (root.flags & ts.TypeFlags.Object) {
    for (const prop of checker.getPropertiesOfType(root)) visit(checker.getTypeOfSymbol(prop), 1);
    for (const info of checker.getIndexInfosOfType(root)) visit(info.type, 1);
  }
  if (checker.isArrayType(root) || root.isUnion()) visit(root, 0);
  return found;
}

function isModel(type: ts.Type): boolean {
  return (
    (type.flags & ts.TypeFlags.Object) !== 0 &&
    type.symbol !== undefined &&
    type.symbol.escapedName !== ts.InternalSymbolName.Class &&
    (type.symbol.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.Class)) !== 0 &&
    (type.symbol.declarations ?? []).some((declaration) => {
      const file = declaration.getSourceFile();
      return !file.isDeclarationFile && !file.fileName.includes("/node_modules/");
    })
  );
}

function fnv(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== "object") return value;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) {
    sorted[key] = canonical((value as Record<string, unknown>)[key]);
  }
  return sorted;
}

function findPermit(
  checker: ts.TypeChecker,
  method: ts.MethodDeclaration,
  where: string,
  warnings: string[],
): { shape: string | undefined; keys: Set<string> } {
  const klass = method.parent;
  const keys = new Set<string>();
  const active = new Set<ts.Node>([method]);
  const combine = (parts: (string | undefined)[], joiner: string): string | undefined => {
    const found = [...new Set(parts.filter((part) => part !== undefined))];
    return found.length <= 1 ? found[0] : found.map((part) => `(${part})`).join(joiner);
  };
  const returns = (node: ts.Statement): boolean =>
    ts.isReturnStatement(node) ||
    ts.isThrowStatement(node) ||
    (ts.isBlock(node) && node.statements.length > 0 && returns(node.statements.at(-1)!));
  const sequence = (statements: readonly ts.Statement[]): string | undefined => {
    const parts: (string | undefined)[] = [];
    for (const [index, statement] of statements.entries()) {
      if (
        ts.isIfStatement(statement) &&
        !statement.elseStatement &&
        returns(statement.thenStatement)
      ) {
        const rest = sequence(statements.slice(index + 1));
        parts.push(
          visit(statement.expression),
          combine([visit(statement.thenStatement), rest], " | "),
        );
        return combine(parts, " & ");
      }
      parts.push(visit(statement));
    }
    return combine(parts, " & ");
  };
  const visit = (node: ts.Node): string | undefined => {
    if (ts.isFunctionLike(node) && !ts.isArrowFunction(node)) return undefined;
    if (ts.isBlock(node)) return sequence(node.statements);
    if (ts.isIfStatement(node)) {
      return combine(
        [
          visit(node.expression),
          combine(
            [visit(node.thenStatement), node.elseStatement && visit(node.elseStatement)],
            " | ",
          ),
        ],
        " & ",
      );
    }
    if (ts.isConditionalExpression(node)) {
      return combine(
        [visit(node.condition), combine([visit(node.whenTrue), visit(node.whenFalse)], " | ")],
        " & ",
      );
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const callee = node.expression;
      const receiver = callee.expression;
      const key =
        ts.isCallExpression(receiver) &&
        ts.isPropertyAccessExpression(receiver.expression) &&
        receiver.expression.name.text === "require" &&
        receiver.arguments.length === 1 &&
        ts.isStringLiteralLike(receiver.arguments[0])
          ? receiver.arguments[0].text
          : undefined;
      if (callee.name.text === "permitBang") {
        warnings.push(`${where}: permitBang permits every key; the request body is untyped`);
        if (key !== undefined) keys.add(key);
        return key === undefined
          ? "Record<string, unknown>"
          : `{ ${JSON.stringify(key)}: Record<string, unknown> }`;
      }
      if (callee.name.text === "permit") {
        const shape = paramsShape(checker, checker.getTypeAtLocation(node), node);
        if (shape !== undefined) {
          if (key !== undefined) keys.add(key);
          else
            for (const arg of node.arguments) if (ts.isStringLiteralLike(arg)) keys.add(arg.text);
          return key === undefined ? shape : `{ ${JSON.stringify(key)}: ${shape} }`;
        }
      }
      if (
        receiver.kind === ts.SyntaxKind.ThisKeyword &&
        callee.name.text.endsWith("Params") &&
        ts.isClassLike(klass)
      ) {
        const parts: (string | undefined)[] = [];
        for (const member of klass.members) {
          if (
            ts.isMethodDeclaration(member) &&
            member.body &&
            !active.has(member) &&
            member.name.getText() === callee.name.text
          ) {
            active.add(member);
            parts.push(visit(member.body));
            active.delete(member);
          }
        }
        return combine(parts, " & ");
      }
    }
    const parts: (string | undefined)[] = [];
    ts.forEachChild(node, (child) => {
      parts.push(visit(child));
    });
    return combine(parts, " & ");
  };
  return { shape: method.body ? visit(method.body) : undefined, keys };
}

function paramsShape(checker: ts.TypeChecker, type: ts.Type, node: ts.Node): string | undefined {
  if (checker.isArrayType(type)) {
    const element = checker.getTypeArguments(type as ts.TypeReference)[0];
    const inner = paramsShape(checker, element, node);
    return inner === undefined ? undefined : `(${inner})[]`;
  }
  if (type.isUnion()) {
    const arms = type.types.map((arm) => paramsShape(checker, arm, node));
    return arms.some((arm) => arm === undefined) ? undefined : arms.join(" | ");
  }
  if (type.symbol?.name !== "Parameters" || !(type.flags & ts.TypeFlags.Object)) return undefined;
  const [shape] = checker.getTypeArguments(type as ts.TypeReference);
  if (!shape) return undefined;
  const members = shape.getProperties().map((prop) => {
    const propType = checker.getTypeOfSymbol(prop);
    const text =
      paramsShape(checker, propType, node) ?? checker.typeToString(propType, node, SCOPED);
    const optional = prop.flags & ts.SymbolFlags.Optional ? "?" : "";
    return `${JSON.stringify(prop.name)}${optional}: ${text}`;
  });
  return `{ ${members.join("; ")} }`;
}

export function openapiChanges(
  committed: Record<string, unknown>,
  generated: Record<string, unknown>,
): string[] {
  const changes: string[] = [];
  const entries = (document: Record<string, unknown>): Map<string, string> => {
    const map = new Map<string, string>();
    const paths = (document.paths ?? {}) as Record<string, Record<string, unknown>>;
    for (const [path, ops] of Object.entries(paths)) {
      for (const [verb, op] of Object.entries(ops)) {
        map.set(`${verb.toUpperCase()} ${path}`, JSON.stringify(canonical(op)));
      }
    }
    const schemas = ((document.components ?? {}) as { schemas?: Record<string, unknown> }).schemas;
    for (const [name, schema] of Object.entries(schemas ?? {})) {
      map.set(`components.schemas.${name}`, JSON.stringify(canonical(schema)));
    }
    for (const key of Object.keys(document)) {
      if (key !== "paths" && key !== "components")
        map.set(key, JSON.stringify(canonical(document[key])));
    }
    return map;
  };
  const before = entries(committed);
  const after = entries(generated);
  for (const [key, value] of before) {
    if (!after.has(key)) changes.push(`- ${key}`);
    else if (after.get(key) !== value) changes.push(`~ ${key}`);
  }
  for (const key of after.keys()) if (!before.has(key)) changes.push(`+ ${key}`);
  return changes;
}

function findAction(
  program: ts.Program,
  controller: string,
  action: string,
): ts.MethodDeclaration | undefined {
  const className = `${camelize(controller.split("/").at(-1)!)}Controller`;
  const file = `/controllers/${controller.replace(/_/g, "-")}-controller`;
  const methodName = camelize(action, false);
  for (const sourceFile of program.getSourceFiles()) {
    if (sourceFile.isDeclarationFile) continue;
    if (sourceFile.fileName.replace(/\.[cm]?[jt]s$/, "").endsWith(file) === false) continue;
    for (const statement of sourceFile.statements) {
      if (!ts.isClassDeclaration(statement) || statement.name?.text !== className) continue;
      for (const member of statement.members) {
        if (ts.isMethodDeclaration(member) && member.name.getText(sourceFile) === methodName) {
          return member;
        }
      }
    }
  }
  return undefined;
}

function findRenders(
  checker: ts.TypeChecker,
  method: ts.MethodDeclaration,
  where: string,
  warnings: string[],
): Map<string, Render[]> {
  const renders = new Map<string, Render[]>();
  const helpers = new Set<ts.MethodDeclaration>([method]);
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && !ts.isArrowFunction(node)) return;
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
      node.expression.name.text === "render" &&
      node.arguments.length > 0 &&
      ts.isObjectLiteralExpression(node.arguments[0])
    ) {
      let json: ts.Expression | undefined;
      let statuses = ["200"];
      for (const prop of node.arguments[0].properties) {
        if (!ts.isPropertyAssignment(prop) || !ts.isIdentifier(prop.name)) continue;
        if (prop.name.text === "json") json = prop.initializer;
        if (prop.name.text === "status") {
          const codes = statusCodes(checker, prop.initializer);
          if (codes.includes(INVALID)) {
            warnings.push(
              `${where}: status ${prop.initializer.getText()} is not a known status code`,
            );
          }
          statuses = [...new Set(codes.map((code) => (code === INVALID ? "default" : code)))];
        }
      }
      if (json) {
        const instances = instantiated(checker, checker.getTypeAtLocation(json), json, helpers);
        for (const status of statuses) {
          const types = renders.get(status) ?? [];
          for (const type of instances) {
            if (!types.some((render) => render.type === type)) types.push({ type, node: json });
          }
          renders.set(status, types);
        }
      }
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.kind === ts.SyntaxKind.ThisKeyword
    ) {
      const helper = checker.getSymbolAtLocation(node.expression)?.valueDeclaration;
      if (helper && ts.isMethodDeclaration(helper) && helper.body && !helpers.has(helper)) {
        helpers.add(helper);
        ts.forEachChild(helper.body, visit);
      }
    }
    ts.forEachChild(node, visit);
  };
  if (method.body) ts.forEachChild(method.body, visit);
  return renders;
}

function instantiated(
  checker: ts.TypeChecker,
  type: ts.Type,
  node: ts.Node,
  helpers: ReadonlySet<ts.MethodDeclaration>,
  seen = new Set<ts.Type>(),
): ts.Type[] {
  if (!(type.flags & ts.TypeFlags.TypeParameter)) return [type];
  if (seen.has(type)) return [];
  seen.add(type);
  let fn: ts.Node | undefined = node.parent;
  while (
    fn &&
    !(
      ts.isFunctionLike(fn) && fn.typeParameters?.some((p) => checker.getTypeAtLocation(p) === type)
    )
  ) {
    fn = fn.parent;
  }
  if (!fn) return [type];
  let callee: ts.Symbol | undefined;
  if (ts.isArrowFunction(fn) && ts.isVariableDeclaration(fn.parent)) {
    callee = checker.getSymbolAtLocation(fn.parent.name);
  } else if (ts.isMethodDeclaration(fn)) {
    callee = checker.getSymbolAtLocation(fn.name);
  } else {
    return [type];
  }
  const index = fn.parameters.findIndex(
    (param) => param.type && checker.getTypeAtLocation(param.type) === type,
  );
  const found: ts.Type[] = [];
  let called = false;
  const visit = (inner: ts.Node): void => {
    if (
      ts.isCallExpression(inner) &&
      checker.getSymbolAtLocation(inner.expression) === callee &&
      inner.arguments[index] !== undefined
    ) {
      called = true;
      const argument = inner.arguments[index];
      found.push(
        ...instantiated(checker, checker.getTypeAtLocation(argument), argument, helpers, seen),
      );
    }
    ts.forEachChild(inner, visit);
  };
  if (index !== -1) {
    for (const helper of helpers) if (helper.body) visit(helper.body);
  }
  return called ? found : [type];
}

function statusCodes(checker: ts.TypeChecker, node: ts.Expression): string[] {
  while (ts.isParenthesizedExpression(node)) node = node.expression;
  if (ts.isConditionalExpression(node)) {
    return [
      ...new Set([...statusCodes(checker, node.whenTrue), ...statusCodes(checker, node.whenFalse)]),
    ];
  }
  if (ts.isNumericLiteral(node) || ts.isStringLiteralLike(node))
    return [statusCode(ts.isNumericLiteral(node) ? Number(node.text) : node.text)];
  const type = checker.getTypeAtLocation(node);
  const members = type.isUnion() ? type.types : [type];
  return [
    ...new Set(
      members.map((member) =>
        member.isNumberLiteral() || member.isStringLiteral() ? statusCode(member.value) : "default",
      ),
    ),
  ];
}

function statusCode(value: string | number): string {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 100 && value <= 599 ? String(value) : INVALID;
  }
  try {
    return String(rackStatusCode(value));
  } catch {
    return INVALID;
  }
}

function openapiPath(path: string): string {
  let required = path;
  while (OPTIONAL.test(required)) required = required.replace(OPTIONAL, "");
  return required.replace(/[:*](\w+)/g, "{$1}");
}

function findReads(
  checker: ts.TypeChecker,
  method: ts.MethodDeclaration,
): {
  params: { key: string | undefined; node: ts.CallExpression; read: string }[];
  requestHeaders: Set<string>;
  responseHeaders: Set<string>;
} {
  const params: { key: string | undefined; node: ts.CallExpression; read: string }[] = [];
  const requestHeaders = new Set<string>();
  const responseHeaders = new Set<string>();
  const helpers = new Set<ts.MethodDeclaration>([method]);
  const named = (node: ts.Node, name: string): boolean =>
    (ts.isIdentifier(node) && node.text === name) ||
    (ts.isPropertyAccessExpression(node) && node.name.text === name);
  const headersOf = (node: ts.Expression): string | undefined => {
    if (!ts.isPropertyAccessExpression(node) || node.name.text !== "headers") return undefined;
    if (named(node.expression, "request")) return "request";
    if (named(node.expression, "response")) return "response";
    return undefined;
  };
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && !ts.isArrowFunction(node)) return;
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const callee = node.expression;
      const literal =
        node.arguments.length > 0 && ts.isStringLiteralLike(node.arguments[0])
          ? node.arguments[0].text
          : undefined;
      const permitted =
        ts.isPropertyAccessExpression(node.parent) &&
        node.parent.expression === node &&
        (node.parent.name.text === "permit" || node.parent.name.text === "permitBang");
      if (named(callee.expression, "params") && PARAMS_READS.has(callee.name.text) && !permitted) {
        params.push({ key: literal, node, read: callee.name.text });
      }
      const owner = headersOf(callee.expression);
      if (owner === "request" && literal !== undefined && callee.name.text !== "set") {
        requestHeaders.add(literal);
      }
      if (owner === "response" && literal !== undefined && callee.name.text === "set") {
        responseHeaders.add(literal);
      }
      if (callee.expression.kind === ts.SyntaxKind.ThisKeyword) {
        const helper = checker.getSymbolAtLocation(callee)?.valueDeclaration;
        if (helper && ts.isMethodDeclaration(helper) && helper.body && !helpers.has(helper)) {
          helpers.add(helper);
          ts.forEachChild(helper.body, visit);
        }
      }
    }
    if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
      const owner = headersOf(node.expression);
      const assigned =
        ts.isBinaryExpression(node.parent) &&
        node.parent.left === node &&
        node.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken;
      if (owner === "request" && !assigned) requestHeaders.add(node.argumentExpression.text);
      if (owner === "response" && assigned) responseHeaders.add(node.argumentExpression.text);
    }
    ts.forEachChild(node, visit);
  };
  if (method.body) ts.forEachChild(method.body, visit);
  return { params, requestHeaders, responseHeaders };
}

function converted(node: ts.Expression): { outer: ts.Expression; conversion?: string } {
  let outer = node;
  let conversion: string | undefined;
  for (;;) {
    const parent = outer.parent;
    if (ts.isParenthesizedExpression(parent) || ts.isAsExpression(parent)) {
      outer = parent;
    } else if (
      ts.isCallExpression(parent) &&
      parent.arguments[0] === outer &&
      /^(?:Number\.)?(?:Number|parseInt|parseFloat|String)$/.test(parent.expression.getText())
    ) {
      const name = parent.expression.getText().replace("Number.", "");
      if (name !== "String") conversion = name;
      outer = parent;
    } else {
      return { outer, conversion };
    }
  }
}

function readType(checker: ts.TypeChecker, node: ts.CallExpression): string {
  if (node.expression.getText().endsWith(".fetch") && node.arguments[1] !== undefined) {
    const fallback = node.arguments[1];
    const type = checker.getBaseTypeOfLiteralType(checker.getTypeAtLocation(fallback));
    if (type.flags & ts.TypeFlags.NumberLike) {
      return ts.isNumericLiteral(fallback) && Number.isInteger(Number(fallback.text))
        ? "integer"
        : "number";
    }
    if (type.flags & ts.TypeFlags.BooleanLike) return "boolean";
    return "string";
  }
  const { conversion } = converted(node);
  if (conversion === "parseInt") return "integer";
  if (conversion === "Number" || conversion === "parseFloat") return "number";
  return "string";
}

function lookupType(checker: ts.TypeChecker, node: ts.CallExpression): string | undefined {
  const { outer } = converted(node);
  let call: ts.Node = outer.parent;
  if (ts.isPropertyAssignment(call) && ts.isObjectLiteralExpression(call.parent)) {
    call = call.parent.parent;
  }
  if (!ts.isCallExpression(call)) return undefined;
  const callee = ts.isPropertyAccessExpression(call.expression)
    ? call.expression.name.text
    : call.expression.getText();
  if (!LOOKUPS.has(callee)) return undefined;
  const expected = checker.getContextualType(outer);
  if (expected === undefined) return undefined;
  const members = expected.isUnion() ? expected.types : [expected];
  if (
    members.every((member) => member.flags & (ts.TypeFlags.NumberLike | ts.TypeFlags.Undefined))
  ) {
    return callee === "find" ? "integer" : "number";
  }
  return undefined;
}

function pathParameters(path: string): ({ name: string } & Record<string, unknown>)[] {
  return [...openapiPath(path).matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
    name,
    in: "path",
    required: true,
    schema: { type: "string" },
  }));
}

function generateSchemas(
  program: ts.Program,
  sources: readonly { file: ts.SourceFile; text: string }[],
  plugins: readonly TscPlugin[],
): Record<string, Schema> {
  const options = program.getCompilerOptions();
  const host = ts.createCompilerHost(options, true);
  const readFile = host.readFile.bind(host);
  const virtual = new Map<string, string>();
  for (const { file, text } of sources) {
    const name = file.fileName;
    const current = virtual.get(name) ?? readFile(name);
    if (current !== undefined) virtual.set(name, `${current}\n${text}`);
  }
  const getSourceFile = host.getSourceFile.bind(host);
  host.readFile = (name) => virtual.get(name) ?? readFile(name);
  host.getSourceFile = (name, languageVersion, ...rest) =>
    virtual.has(name)
      ? ts.createSourceFile(name, virtual.get(name)!, languageVersion, true)
      : getSourceFile(name, languageVersion, ...rest);
  const typed = createVirtualizedProgram({
    rootNames: program.getRootFileNames(),
    options,
    plugins,
    host,
  });
  const config: CompletedConfig = {
    ...DEFAULT_CONFIG,
    additionalProperties: true,
    expose: "none",
    topRef: false,
    jsDoc: "none",
    skipTypeCheck: true,
  };
  const generator = new SchemaGenerator(
    typed,
    createParser(typed, config),
    createFormatter(config),
    config,
  );
  const schemas: Record<string, Schema> = {};
  for (const fileName of virtual.keys()) {
    const sourceFile = typed.getSourceFile(fileName)!;
    const unresolved = new Set(
      ts
        .getPreEmitDiagnostics(typed, sourceFile)
        .map((d) => sourceFile.getLineAndCharacterOfPosition(d.start ?? 0).line),
    );
    for (const statement of sourceFile.statements) {
      if (!ts.isTypeAliasDeclaration(statement) || !statement.name.text.startsWith(ALIAS)) continue;
      if (unresolved.has(sourceFile.getLineAndCharacterOfPosition(statement.getStart()).line))
        continue;
      let generated: Schema;
      try {
        generated = generator.createSchemaFromNodes([statement]);
      } catch {
        continue;
      }
      const {
        $schema: _,
        definitions,
        ...schema
      } = JSON.parse(JSON.stringify(generated)) as Schema;
      schemas[statement.name.text] =
        definitions && Object.keys(definitions).length > 0 ? { ...schema, definitions } : schema;
    }
  }
  return schemas;
}

export async function buildOpenapi(
  opts: { cwd: string; project?: string; output?: string; check?: boolean; client?: boolean } = {
    cwd: ".",
  },
): Promise<OpenapiResult> {
  const path = getPath();
  const fs = getFs();
  const cwd = path.resolve(opts.cwd);
  const actionpack = "@blazetrails/actionpack";
  const { RoutesInspector } = (await import(actionpack)) as {
    RoutesInspector: new (routes: Iterable<unknown>) => {
      format(formatter: OpenapiFormatter): OpenapiRoute[];
    };
  };
  for (const ext of ["ts", "js"]) {
    const application = path.join(cwd, `config/application.${ext}`);
    if (await fs.exists(application)) {
      await import(path.pathToFileURL!(application).href);
      break;
    }
  }
  const application = TopLevel.Trails?.application;
  if (application && !application.initialized()) await application.initializeBang();
  if (application && (await application.reloadRoutesUnlessLoaded()) === false) {
    for (const ext of ["ts", "js"]) {
      const routesFile = path.join(cwd, `config/routes.${ext}`);
      if (await fs.exists(routesFile)) {
        await rbFLoad(routesFile);
        break;
      }
    }
  }
  const routeSet = (
    application as { routes?(): { routes(): Iterable<unknown> } } | undefined
  )?.routes?.();
  const routes = routeSet
    ? new RoutesInspector(routeSet.routes()).format(new OpenapiFormatter())
    : [];
  const configPath = path.resolve(cwd, opts.project ?? "tsconfig.json");
  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, path.dirname(configPath));
  const plugins = await modelsPlugins(cwd, parsed.fileNames);
  const program = createVirtualizedProgram({
    rootNames: parsed.fileNames,
    options: parsed.options,
    plugins,
  });
  const result = openapiDocument(program, routes, undefined, plugins);
  const output = path.resolve(cwd, opts.output ?? "tmp/openapi.json");
  const text = JSON.stringify(result.document, null, 2) + "\n";
  const client = path.join(cwd, "app/javascript/api.generated.ts");
  const clientText = openapiClient(result.document);
  if (opts.check) {
    const committed = (await fs.exists(output)) ? await fs.readFile(output, "utf8") : undefined;
    const changes =
      committed === text
        ? []
        : committed === undefined
          ? [`+ ${output}`]
          : openapiChanges(JSON.parse(committed) as Record<string, unknown>, result.document);
    if (committed !== undefined && committed !== text && changes.length === 0) {
      changes.push("~ formatting");
    }
    if (opts.client) {
      const committedClient = (await fs.exists(client))
        ? await fs.readFile(client, "utf8")
        : undefined;
      if (committedClient === undefined) changes.push(`+ ${client}`);
      else if (committedClient !== clientText) changes.push(`~ ${client}`);
    }
    return { ...result, output, changes };
  }
  await fs.mkdir!(path.dirname(output), { recursive: true });
  await fs.writeFile!(output, text);
  if (opts.client) {
    await fs.mkdir!(path.dirname(client), { recursive: true });
    await fs.writeFile!(client, clientText);
  }
  return { ...result, output };
}
