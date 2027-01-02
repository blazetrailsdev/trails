import ts from "typescript-5";
import { createVirtualizedProgram, type TscPlugin } from "@blazetrails/tsc-core";
import { initializeForBuild } from "../build-views.js";
import { modelsPlugins } from "../models-plugins.js";
import {
  SchemaGenerator,
  createFormatter,
  createParser,
  DEFAULT_CONFIG,
  type CompletedConfig,
  type Schema,
} from "ts-json-schema-generator";
import { camelize, dasherize, underscore } from "@blazetrails/activesupport";
import { KeyFormatter } from "@blazetrails/jbuilder/key-formatter";
import { statusCode as rackStatusCode } from "@blazetrails/rack";
import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { rbFLoad } from "@blazetrails/ruby-compat/load";
import { TopLevel } from "@blazetrails/ruby-compat/object";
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
  text: () => string;
  component?: string;
  array?: boolean;
  type?: ts.Type;
}

interface Render {
  type: ts.Type;
  node: ts.Node;
  members?: Map<string, ts.Type>;
}

interface RawRead {
  json: boolean;
  type?: ts.Type;
  node: ts.Node;
}

interface Pending {
  target: Record<string, unknown>;
  key: string;
  wrap: (schema: unknown) => unknown;
  aliases: Body[];
  where: string;
  compose?: (schemas: unknown[]) => unknown;
}

type Shape =
  | { type: ts.Type; node: ts.Node; keyFormatter?: KeyFormatter }
  | { members: Map<string, Shape> }
  | { items: Shape };

const PRINT = ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseFullyQualifiedType;
const SCOPED = ts.TypeFormatFlags.NoTruncation;
const ALIAS = "TrailsOpenapi";
const INVALID = "invalid";
const TRUNCATED = "__trailsOpenapiTruncated";
const REFERENCE = "__trailsOpenapiReference";
const QUERY_VERBS = new Set(["GET", "HEAD", "DELETE"]);
const PARAMS_READS = new Set(["get", "fetch", "has", "hasKey", "isKey", "include", "require"]);
const LOOKUPS = new Set(["find", "findBy", "findByBang"]);
const NOT_FOUND_ANCESTORS = new Map([
  ["RecordNotFound", /\/activerecord\/(?:lib|dist)\/errors\.(?:d\.)?[cm]?[jt]s$/],
  ["ActiveRecordError", /\/activerecord\/(?:lib|dist)\/errors\.(?:d\.)?[cm]?[jt]s$/],
  ["StandardError", /\/ruby-compat\/(?:lib|dist)\//],
  ["Exception", /\/ruby-compat\/(?:lib|dist)\//],
]);
const NOT_FOUND_NAMES = new Set([
  "ActiveRecord::RecordNotFound",
  "ActiveRecord::ActiveRecordError",
  "StandardError",
  "Exception",
]);
const COLLECTIONS = new Set(["Relation", "CollectionProxy", "AssociationProxy"]);
const TIMES = new Set(["Time", "DateTime", "Date"]);
const BEFORE_ACTIONS = new Set(["beforeAction", "appendBeforeAction", "prependBeforeAction"]);

const IMPORT_TYPE =
  /import\("(?![^"]*\.json")((?:\.{0,2}\/|[A-Za-z]:\/)[^"]+?)(?:\.[cm]?[jt]s)?"(?:, \{[^)]*\})?\)/g;
const OPTIONAL = /\([^()]*\)/;
const TEMPORAL_FILE = "/__trails_openapi_temporal.d.ts";
const TEMPORAL_LIB = `declare namespace Temporal {
  type Duration = string;
  type Instant = string;
  type PlainDate = string;
  type PlainDateTime = string;
  type PlainMonthDay = string;
  type PlainTime = string;
  type PlainYearMonth = string;
  type ZonedDateTime = string;
}`;
const UNTYPED = new Set(["unknown", "any", "Record<string, unknown>", "Record<string, any>"]);

export class OpenapiFormatter {
  readonly routes: OpenapiRoute[] = [];

  header(): void {}
  sectionTitle(): void {}
  noRoutes(): void {}
  footer(): void {}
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
  templates: ReadonlySet<string> = new Set(),
  root: string = program.getCurrentDirectory(),
): OpenapiResult {
  const checker = program.getTypeChecker();
  const warnings: string[] = [];
  const pending: Pending[] = [];
  const sources: { file: ts.SourceFile; text: string }[] = [];
  const paths: Record<string, Record<string, unknown>> = {};
  const components = new Map<string, { alias: string; type: ts.Type; key: string }>();
  const named = new Map<ts.Type, string>();
  const formatted = templates.size > 0 && keyFormatted(program);
  const keyFormatter = formatted ? undefined : globalKeyFormatter(program);
  const deepFormatKeys = formatted ? false : globalDeepFormatKeys(program);
  if (formatted) {
    warnings.push(
      "jbuilder keys are formatted (keyFormat / deepFormatKeys); jbuilder bodies are untyped",
    );
  }
  const print = (
    type: ts.Type,
    node: ts.Node,
    parents: readonly ts.Type[] = [],
    bound?: ReadonlyMap<string, ts.Type>,
  ): string => {
    const body = encoded(checker, type);
    const isList = checker.isArrayType(body);
    const model = parents.length > 0 && isModel(body) ? componentFor(checker, body) : undefined;
    if (model) return `{ ${REFERENCE}: ${JSON.stringify(component(model, node))} }`;
    const expanded = bound !== undefined || (parents.length > 0 && expands(checker, body));
    if (!expanded && !shaped(checker, body)) {
      return checker.typeToString(body, node, SCOPED);
    }
    if (parents.includes(body) || parents.length > 32) return `{ ${TRUNCATED}: true }`;
    if (body.isStringLiteral() || body.isNumberLiteral()) return JSON.stringify(body.value);
    const inner = (member: ts.Type): string => print(member, node, [...parents, body]);
    const held = collected(checker, body);
    if (held !== undefined) {
      return held.keyed ? `{ [key: string]: ${inner(held.value)} }` : `(${inner(held.value)})[]`;
    }
    if (checker.isTupleType(body)) {
      const { elementFlags } = (body as ts.TypeReference).target as ts.TupleType;
      const elements = checker.getTypeArguments(body as ts.TypeReference).map((element, index) => {
        if (elementFlags[index] & ts.ElementFlags.Rest) return `...(${inner(element)})[]`;
        return elementFlags[index] & ts.ElementFlags.Optional
          ? `(${inner(element)})?`
          : inner(element);
      });
      return `[${elements.join(", ")}]`;
    }
    if (isList) {
      return `(${inner(checker.getTypeArguments(body as ts.TypeReference)[0])})[]`;
    }
    if (body.isUnion()) {
      const nullish = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
      const isBoolean = (arm: ts.Type): boolean => (arm.flags & ts.TypeFlags.BooleanLiteral) !== 0;
      const whole = body.types.filter(isBoolean).length === 2;
      const arms = [...body.types]
        .sort((a, b) => (a.flags & nullish ? 1 : 0) - (b.flags & nullish ? 1 : 0))
        .filter((arm) => !whole || !isBoolean(arm))
        .map(inner);
      return [...(whole ? ["boolean"] : []), ...arms].join(" | ");
    }
    if (body.isIntersection() && !body.types.every((arm) => arm.flags & ts.TypeFlags.Object)) {
      return `(${body.types.map(inner).join(" & ")})`;
    }
    const members = serialized(checker, body).map((prop) => {
      const optional = prop.flags & ts.SymbolFlags.Optional ? "?" : "";
      const member = bound?.get(prop.name) ?? checker.getTypeOfSymbol(prop);
      return `${JSON.stringify(prop.name)}${optional}: ${inner(member)}`;
    });
    for (const info of checker.getIndexInfosOfType(body)) {
      members.push(`[key: ${checker.typeToString(info.keyType)}]: ${inner(info.type)}`);
    }
    return `{ ${members.join("; ")} }`;
  };
  const describe = (type: ts.Type, node: ts.Node): string =>
    checker.typeToString(type, node, ts.TypeFormatFlags.None);
  const source = (text: string, node: ts.Node): string => {
    const alias = `${ALIAS}${sources.length}`;
    sources.push({
      file: node.getSourceFile(),
      text: `export type ${alias} = ${text.replace(IMPORT_TYPE, 'import("$1.js")')};`,
    });
    return alias;
  };
  const portable = (key: string): string =>
    key.replace(/import\("([^"]+)"/g, (_, file: string) => {
      const relative = getPath().relative!(root, file).replace(/\\/g, "/");
      return `import("${relative}"`;
    });
  const component = (model: { name: string; type: ts.Type }, node: ts.Node): string => {
    const key = checker.typeToString(model.type, undefined, PRINT);
    let name = model.name;
    while (components.has(name) && components.get(name)!.key !== key) {
      name = `${name}_${fnv(portable(key))}`;
    }
    named.set(model.type, name);
    if (!components.has(name)) {
      const aliased = model.type.aliasSymbol !== undefined;
      const declaration = model.type.symbol?.declarations?.[0];
      const at = aliased ? node : (declaration?.getSourceFile() ?? node);
      const { target } = model.type as ts.TypeReference;
      const unnameable =
        model.type.getProperty("asJson") === undefined &&
        ((target?.typeParameters?.length ?? 0) > 0 ||
          (declaration !== undefined && !ts.isSourceFile(declaration.parent)));
      const entry = { alias: "", type: model.type, key };
      components.set(name, entry);
      const text =
        aliased && !shaped(checker, model.type)
          ? checker.typeToString(model.type, node, SCOPED | ts.TypeFormatFlags.InTypeAlias)
          : print(model.type, at, [], unnameable ? new Map() : undefined);
      entry.alias = source(text, at);
      for (const inner of nestedModels(checker, model.type)) component(inner, at);
    }
    return name;
  };
  const body = ({ type: rendered, node }: Render, text: string): Body => {
    const json = encoded(checker, rendered);
    const type = json === settled(checker, rendered) ? rendered : json;
    const named = (): string => describe(rendered, node);
    const model = componentFor(checker, type);
    if (!model) {
      for (const inner of nestedModels(checker, type)) component(inner, node);
      return { alias: source(text, node), text: named, type };
    }
    const name = component(model, node);
    return {
      alias: components.get(name)!.alias,
      text: named,
      component: name,
      array: model.array,
      type,
    };
  };

  for (const route of routes) {
    const [endpoint] = route.reqs.split(" ");
    const hash = endpoint.indexOf("#");
    if (hash === -1) continue;
    const controller = endpoint.slice(0, hash);
    const action = endpoint.slice(hash + 1);
    const where = `${camelize(controller)}Controller#${camelize(action, false)}`;
    const method = findAction(program, controller, action);
    const sites = new Map<string, ts.Node[]>();
    const bare = new Map<string, boolean>();
    const views: { view: string; status: string; at?: ts.Node }[] = [];
    const renders = method
      ? findRenders(checker, method, where, warnings, sites, bare, views, action)
      : new Map<string, Render[]>();
    if (renders.size === 0 && bare.size === 0 && views.length === 0)
      views.push({ view: action, status: "200" });
    const prefixes =
      method && ts.isClassDeclaration(method.parent)
        ? _prefixes(checker, method.parent)
        : [dasherize(controller)];
    const jbuilder = views.flatMap(({ view, status, at }) => {
      const found = (view.includes("/") ? [view] : prefixes.map((prefix) => `${prefix}/${view}`))
        .map((name) => `${name}.json.jbuilder`)
        .find((name) => templates.has(name));
      return found === undefined ? [] : [{ view: found, status, at }];
    });
    for (const { status, at } of jbuilder) {
      if (at) sites.set(status, [...(sites.get(status) ?? []), at]);
    }
    const unrendered = renders.size === 0 && bare.size === 0 && jbuilder.length === 0;
    if (method) {
      const rescues = findRescues(checker, method);
      for (const handler of rescues.handlers) {
        const handled: string[] = [];
        const at =
          ts.isMethodDeclaration(handler) && ts.isClassLike(handler.parent)
            ? `${handler.parent.name?.text ?? "(anonymous)"}#${propertyName(handler.name)}`
            : where;
        const found = findRenders(checker, handler, at, handled, sites, bare);
        for (const warning of handled) if (!warnings.includes(warning)) warnings.push(warning);
        for (const [status, types] of found) {
          const merged = renders.get(status) ?? [];
          for (const render of types) {
            if (!merged.some((known) => known.type === render.type)) merged.push(render);
          }
          renders.set(status, merged);
        }
      }
      if (!rescues.coversNotFound && raisesNotFound(checker, method)) {
        bare.set("404", bare.get("404") === true);
      }
    }
    const {
      shape: permitted,
      keys: bodyKeys,
      required: permitRequired,
      binary,
    } = method
      ? findPermit(checker, method, where, warnings)
      : { shape: undefined, keys: new Set<string>(), required: false, binary: [] };
    const scalars = new Map<string, { type: string; required: boolean }>();
    const integers = new Set<string>();
    const responses: Record<string, unknown> = {};
    const op: Record<string, unknown> = { operationId: `${controller}#${action}`, responses };
    const parameters = pathParameters(route.path);
    const reads = method
      ? findReads(checker, method)
      : {
          params: [],
          requestHeaders: new Map<string, boolean>(),
          responseHeaders: [],
          unpermitted: [],
        };
    for (const key of reads.unpermitted) {
      warnings.push(`${where}: params read not documented (${key})`);
    }
    const query = new Map<string, { name: string } & Record<string, unknown>>();
    const queried = route.verb.split("|").every((verb) => verb === "" || QUERY_VERBS.has(verb));
    const uploads = reads.params.some(
      ({ key, node }) => key !== undefined && uploadMember(checker, node, key, []) !== undefined,
    );
    const raw = method && !permitted && !uploads ? findRaw(checker, method) : undefined;
    for (const read of reads.params) {
      if (read.key === undefined) {
        warnings.push(`${where}: params key ${read.node.arguments[0]?.getText()} is not a literal`);
        continue;
      }
      const inPath = parameters.find((parameter) => parameter.name === read.key);
      if (inPath) {
        const type = lookupType(checker, read.node);
        if (type !== undefined) inPath.schema = { type };
      } else if (bodyKeys.has(read.key) || (raw?.json && raw.type?.getProperty(read.key))) {
        continue;
      } else if (queried || raw) {
        const entry = query.get(read.key) ?? {
          name: read.key,
          in: "query",
          required: false,
          schema: { type: "string" },
        };
        const type = readType(checker, read.node);
        if (type !== "string") entry.schema = { type };
        if (
          read.read === "require" ||
          (read.read === "fetch" && read.node.arguments.length === 1)
        ) {
          entry.required = true;
        }
        query.set(read.key, entry);
      } else if (
        route.verb.split("|").some((verb) => verb === "POST" || verb === "PUT" || verb === "PATCH")
      ) {
        const prior = scalars.get(read.key);
        const required =
          read.read === "require" ||
          (read.read === "fetch" && read.node.arguments.length === 1) ||
          prior?.required === true;
        const readAs = readType(checker, read.node);
        if (readAs === "integer") integers.add(read.key);
        const type =
          readAs === "integer"
            ? "number"
            : readAs === "array"
              ? "unknown[]"
              : readAs === "object"
                ? "Record<string, unknown>"
                : readAs;
        const upload = uploadMember(checker, read.node, read.key, binary);
        const hash = hashMember(checker, read.node, read.key, nestedRequired(checker, read.node));
        scalars.set(read.key, { type: upload ?? hash ?? prior?.type ?? type, required });
      } else {
        warnings.push(`${where}: params read not documented (${read.key})`);
      }
    }
    parameters.push(...query.values());
    for (const [name, required] of reads.requestHeaders) {
      parameters.push({ name, in: "header", required, schema: { type: "string" } });
    }
    if (parameters.length > 0) op.parameters = parameters;
    const located = (status: string, headers: Record<string, unknown>): Record<string, unknown> =>
      bare.get(status) === true
        ? {
            headers: {
              ...(headers.headers as Record<string, unknown> | undefined),
              Location: { schema: { type: "string" } },
            },
          }
        : headers;
    const headersFor = (at: readonly ts.Node[] | undefined): Record<string, unknown> => {
      const names = reads.responseHeaders
        .filter((header) => at === undefined || at.some((render) => precedes(header.at, render)))
        .map((header) => header.name);
      if (names.length === 0) return {};
      return {
        headers: Object.fromEntries(
          [...new Set(names)].map((name) => [name, { schema: { type: "string" } }]),
        ),
      };
    };
    if (permitted || scalars.size > 0) {
      const members = [...scalars].map(
        ([key, { type, required }]) => `${JSON.stringify(key)}${required ? "" : "?"}: ${type}`,
      );
      const split = permitted === undefined ? [] : topLevelMembers(permitted);
      const text =
        split === undefined
          ? `(${permitted}) & { ${members.join("; ")} }`
          : `{ ${[...split, ...members].join("; ")} }`;
      const required = permitRequired || [...scalars.values()].some((scalar) => scalar.required);
      const type = binary.length > 0 ? "multipart/form-data" : "application/json";
      const requestBody = { required, content: { [type]: {} } };
      op.requestBody = requestBody;
      pending.push({
        target: requestBody,
        key: "content",
        wrap: (schema) => {
          type Node = {
            properties?: Record<string, { type?: string }>;
            anyOf?: Node[];
          };
          const restore = ({ properties, anyOf }: Node): void => {
            for (const key of integers) {
              if (properties?.[key]?.type === "number") properties[key].type = "integer";
            }
            for (const arm of anyOf ?? []) restore(arm);
          };
          restore(schema as Node);
          return { [type]: { schema: binaryFormat(schema, binary) } };
        },
        aliases: [{ alias: source(text, method!), text: () => text }],
        where,
      });
    } else if (raw) {
      const { json, type, node } = raw;
      const content = json ? "application/json" : "application/octet-stream";
      const requestBody: Record<string, unknown> = { required: false, content: { [content]: {} } };
      op.requestBody = requestBody;
      if (!json) {
        requestBody.content = { [content]: { schema: { type: "string", format: "binary" } } };
      } else if (type === undefined || UNTYPED.has(print(type, node))) {
        warnings.push(`${where}: request body is untyped`);
      } else {
        pending.push({
          target: requestBody,
          key: "content",
          wrap: (schema) => ({ [content]: { schema } }),
          aliases: [body({ type, node }, print(type, node))],
          where,
        });
      }
    }
    for (const [status, types] of renders) {
      const aliases: Pending["aliases"] = [];
      const typed = types.flatMap((render) => unencoded(checker, render));
      if (typed.length === 0) warnings.push(`${where}: json body is untyped (string)`);
      for (const render of typed) {
        const { type, members } = render;
        const text = print(type, render.node, [], members);
        const model = untypedModel(checker, type, members);
        if (model !== undefined) {
          warnings.push(
            `${where}: json body type cannot be named (${describe(type, render.node)}): ${untypedReason(checker, model)}`,
          );
          aliases.length = 0;
          break;
        }
        if (UNTYPED.has(text) || type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) {
          warnings.push(`${where}: json body is untyped (${text})`);
          aliases.length = 0;
          break;
        }
        aliases.push(body(render, text));
      }
      responses[status] = {
        description: status,
        ...located(status, headersFor(sites.get(status))),
        content: { "application/json": {} },
      };
      if (aliases.length > 0) {
        pending.push({
          target: responses,
          key: status,
          wrap: (schema) => ({
            description: status,
            ...located(status, headersFor(sites.get(status))),
            content: { "application/json": { schema } },
          }),
          aliases,
          where,
        });
      }
    }
    for (const { view, status } of jbuilder) {
      if (status in responses) continue;
      responses[status] = {
        description: status,
        ...located(status, headersFor(sites.get(status))),
        content: { "application/json": {} },
      };
      const shape = formatted
        ? undefined
        : jbuilderShape(checker, program, view, prefixes, templates, {
            keyFormatter,
            deepFormatKeys,
          });
      const leaves: Body[] = [];
      let reason = "";
      const collect = (at: Shape): boolean => {
        if ("members" in at) return [...at.members.values()].every(collect);
        if ("items" in at) return collect(at.items);
        const type = checker.getBaseTypeOfLiteralType(at.type);
        const text = print(type, at.node);
        if (UNTYPED.has(text) || type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) {
          return false;
        }
        const model = untypedModel(checker, type);
        if (model !== undefined) {
          reason = `: ${untypedReason(checker, model)}`;
          return false;
        }
        leaves.push(body({ type, node: at.node }, text));
        return true;
      };
      if (shape === undefined || !collect(shape)) {
        warnings.push(`${where}: json body is untyped (app/views/${view})${reason}`);
        continue;
      }
      pending.push({
        target: responses,
        key: status,
        wrap: (schema) => ({
          description: status,
          ...located(status, headersFor(sites.get(status))),
          content: { "application/json": { schema } },
        }),
        aliases: leaves,
        where,
        compose: (schemas) => {
          let next = 0;
          const build = (at: Shape): unknown => {
            if ("items" in at) return { type: "array", items: build(at.items) };
            if (!("members" in at)) {
              const schema = schemas[next++];
              return "keyFormatter" in at
                ? formatKeys(checker, at.type, schema, at.keyFormatter)
                : schema;
            }
            const properties = Object.fromEntries(
              [...at.members].map(([key, member]) => [key, build(member)]),
            );
            return { type: "object", properties, required: Object.keys(properties) };
          };
          return build(shape);
        },
      });
    }
    for (const status of bare.keys()) {
      if (status in responses) continue;
      const headers = located(status, headersFor(sites.get(status))).headers as
        Record<string, unknown> | undefined;
      responses[status] = headers ? { description: status, headers } : { description: status };
    }
    if (unrendered) responses.default = { description: "default", ...headersFor(undefined) };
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
      const type = encoded(checker, rendered);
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
      if (checker.isTupleType(type) && Array.isArray(node.items)) {
        const elements = checker.getTypeArguments(type as ts.TypeReference);
        const items = node.items.map((item, index) => hoist(elements[index], item, depth + 1));
        return node.additionalItems === undefined
          ? { ...node, items }
          : {
              ...node,
              items,
              additionalItems: hoist(elements[items.length], node.additionalItems, depth + 1),
            };
      }
      if (!(type.flags & ts.TypeFlags.Object)) return schema;
      const held = collected(checker, type);
      if (held?.keyed === false && node.items !== undefined) {
        return { ...node, items: hoist(held.value, node.items, depth + 1) };
      }
      const value = held?.value ?? checker.getIndexInfosOfType(type)[0]?.type;
      const indexed =
        value && node.additionalProperties !== null && typeof node.additionalProperties === "object"
          ? { additionalProperties: hoist(value, node.additionalProperties, depth + 1) }
          : {};
      if (node.properties === undefined) return { ...node, ...indexed };
      const properties = { ...(node.properties as Record<string, unknown>) };
      for (const prop of checker.getPropertiesOfType(type)) {
        if (!(prop.name in properties)) continue;
        properties[prop.name] = hoist(
          checker.getTypeOfSymbol(prop),
          properties[prop.name],
          depth + 1,
        );
      }
      return { ...node, ...indexed, properties };
    };
    const use = (name: string): void => {
      if (name in used) return;
      const { alias, type } = components.get(name)!;
      used[name] = null;
      used[name] = hoist(type, referenced(schemas[alias]));
    };
    const referenced = (schema: unknown): unknown => {
      if (schema === null || typeof schema !== "object") return schema;
      if (Array.isArray(schema)) return schema.map(referenced);
      const { properties } = schema as { properties?: Record<string, { const?: unknown }> };
      const name = properties?.[REFERENCE]?.const;
      if (typeof name === "string") {
        use(name);
        return { $ref: `#/components/schemas/${name}` };
      }
      return Object.fromEntries(Object.entries(schema).map(([k, v]) => [k, referenced(v)]));
    };
    const reached = (schema: unknown, names: Set<string> = new Set()): Set<string> => {
      const text = JSON.stringify(schema) ?? "";
      for (const [, name] of text.matchAll(/"#\/components\/schemas\/([^"]+)"/g)) {
        if (names.has(name)) continue;
        names.add(name);
        reached(used[name], names);
      }
      return names;
    };
    const truncated = (schema: unknown): boolean =>
      [schema, ...[...reached(schema)].map((name) => used[name])].some((part) => {
        const text = JSON.stringify(part) ?? "";
        return text.includes(TRUNCATED) || text.includes('"#/definitions/');
      });
    for (const { target, key, wrap, aliases, where, compose } of pending) {
      const bodies = aliases.map(({ alias, component, array, type }) => {
        if (component === undefined) return hoist(type, referenced(schemas[alias]));
        use(component);
        const ref = { $ref: `#/components/schemas/${component}` };
        return array ? { type: "array", items: ref } : ref;
      });
      const unnamed = aliases.find(
        ({ alias }, index) =>
          schemas[alias] === undefined ||
          [...reached(bodies[index])].some((name) => used[name] === undefined),
      );
      if (unnamed) {
        warnings.push(`${where}: json body type cannot be named (${unnamed.text()})`);
        continue;
      }
      const recursive = aliases.find((_, index) => truncated(bodies[index]));
      if (recursive) {
        warnings.push(
          `${where}: json body type cannot be named (${recursive.text()}): it nests itself; declare it as an interface`,
        );
        continue;
      }
      if (compose) {
        target[key] = wrap(compose(bodies));
        continue;
      }
      const branches = [
        ...new Map(bodies.map((schema) => [JSON.stringify(canonical(schema)), schema])).values(),
      ];
      target[key] = wrap(branches.length === 1 ? branches[0] : { oneOf: branches });
    }
    const names = [...reached(paths)];
    if (names.length > 0) {
      document.components = { schemas: Object.fromEntries(names.map((n) => [n, used[n]])) };
    }
  }

  return { document: canonical(document) as Record<string, unknown>, warnings };
}

function jbuilderShape(
  checker: ts.TypeChecker,
  program: ts.Program,
  view: string,
  prefixes: readonly string[],
  templates: ReadonlySet<string>,
  builder: { keyFormatter: KeyFormatter | undefined; deepFormatKeys: boolean },
  depth = 0,
): Shape | undefined {
  const _key = (key: string): string =>
    builder.keyFormatter ? builder.keyFormatter.format(key) : key;
  const _scope = <T>(yieldBlock: () => T): T => {
    const [parentFormatter, parentDeepFormatKeys] = [builder.keyFormatter, builder.deepFormatKeys];
    try {
      return yieldBlock();
    } finally {
      [builder.keyFormatter, builder.deepFormatKeys] = [parentFormatter, parentDeepFormatKeys];
    }
  };
  const _formatKeys = (leaf: { type: ts.Type; node: ts.Node }): Shape =>
    builder.deepFormatKeys ? { ...leaf, keyFormatter: builder.keyFormatter } : leaf;
  const file = program
    .getSourceFiles()
    .find((f) => f.fileName.endsWith(`/.trails/views/${view}.ts`));
  const render = file?.statements.find(ts.isFunctionDeclaration);
  if (render?.body === undefined || depth > 8) return undefined;
  const partial = (name: ts.Expression | undefined): Shape | undefined => {
    if (name === undefined || !ts.isStringLiteral(name)) return undefined;
    const slash = name.text.lastIndexOf("/");
    const found = (
      slash === -1
        ? prefixes.map((prefix) => `${prefix}/_${name.text}`)
        : [`${name.text.slice(0, slash)}/_${name.text.slice(slash + 1)}`]
    )
      .map((rel) => `${rel}.json.jbuilder`)
      .find((rel) => templates.has(rel));
    return found === undefined
      ? undefined
      : jbuilderShape(checker, program, found, prefixes, templates, builder, depth + 1);
  };
  const extracted = (object: ts.Expression, keys: readonly ts.Expression[]): Shape | undefined => {
    const members = new Map<string, Shape>();
    const type = checker.getNonNullableType(checker.getTypeAtLocation(object));
    const element = checker.isArrayType(type)
      ? checker.getTypeArguments(type as ts.TypeReference)[0]
      : type;
    for (const key of keys) {
      if (!ts.isStringLiteral(key)) return undefined;
      const prop = element.getProperty(key.text);
      if (prop === undefined) return undefined;
      members.set(_key(key.text), _formatKeys({ type: checker.getTypeOfSymbol(prop), node: key }));
    }
    return checker.isArrayType(type) ? { items: { members } } : { members };
  };
  const hash = (
    type: ts.Type,
    node: ts.Node,
    keyFormatter: KeyFormatter | undefined,
  ): Map<string, Shape> | undefined => {
    const declarations = type.getSymbol()?.getDeclarations() ?? [];
    if (
      !(type.flags & ts.TypeFlags.Object) ||
      type.getCallSignatures().length > 0 ||
      type.getConstructSignatures().length > 0 ||
      checker.isArrayType(type) ||
      checker.isTupleType(type) ||
      checker.getIndexInfosOfType(type).length > 0 ||
      declarations.some((d) => ts.isClassLike(d))
    ) {
      return undefined;
    }
    const merged = new Map<string, Shape>();
    for (const prop of type.getProperties()) {
      const value = checker.getTypeOfSymbol(prop);
      if (
        prop.flags & (ts.SymbolFlags.Optional | ts.SymbolFlags.Method) ||
        value.getCallSignatures().length > 0
      ) {
        return undefined;
      }
      merged.set(
        keyFormatter ? keyFormatter.format(prop.name) : prop.name,
        keyFormatter ? { type: value, node, keyFormatter } : { type: value, node },
      );
    }
    return merged;
  };
  const isHash = (type: ts.Type): boolean => {
    if (type.isUnion()) return type.types.some(isHash);
    const declarations = type.getSymbol()?.getDeclarations() ?? [];
    return (
      (type.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)) !== 0 &&
      type.getCallSignatures().length === 0 &&
      type.getConstructSignatures().length === 0 &&
      !checker.isArrayType(type) &&
      !checker.isTupleType(type) &&
      !declarations.some((d) => ts.isClassLike(d))
    );
  };
  const deepMerge = (current: Shape, update: Shape): Shape | undefined => {
    const members = (shape: Shape): Map<string, Shape> | false | undefined =>
      "members" in shape
        ? shape.members
        : "items" in shape || !isHash(shape.type)
          ? false
          : hash(shape.type, shape.node, shape.keyFormatter);
    const left = members(current);
    const right = members(update);
    if (left === false || right === false) return update;
    if (left === undefined || right === undefined) return undefined;
    const merged = new Map(left);
    for (const [key, member] of right) {
      const existing = merged.get(key);
      const value = existing === undefined ? member : deepMerge(existing, member);
      if (value === undefined) return undefined;
      merged.set(key, value);
    }
    return { members: merged };
  };
  const mentionsJson = (node: ts.Node): boolean =>
    (ts.isIdentifier(node) &&
      node.text === "json" &&
      !(ts.isVariableDeclaration(node.parent) && node.parent.name === node) &&
      !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) &&
      !(ts.isPropertyAccessExpression(node.parent) && node.parent.name.text === "targetBang")) ||
    ts.forEachChild(node, mentionsJson) === true;
  const scope = (
    statements: readonly ts.Node[],
    members: Map<string, Shape>,
    root = false,
  ): boolean => {
    let cachedRoot = false;
    for (const statement of statements) {
      const outer = ts.isExpressionStatement(statement) ? statement.expression : statement;
      const expression = ts.isAwaitExpression(outer) ? outer.expression : outer;
      const callee = ts.isCallExpression(expression) ? expression.expression : undefined;
      if (
        callee === undefined ||
        !ts.isPropertyAccessExpression(callee) ||
        !ts.isIdentifier(callee.expression) ||
        callee.expression.text !== "json"
      ) {
        if (mentionsJson(statement)) return false;
        continue;
      }
      if (cachedRoot || members.has("")) return false;
      const args = (expression as ts.CallExpression).arguments;
      const name = callee.name.text;
      const block = (fn: ts.Expression): Shape | undefined => {
        if (!ts.isArrowFunction(fn) && !ts.isFunctionExpression(fn)) return undefined;
        const nested = new Map<string, Shape>();
        const body = ts.isBlock(fn.body) ? fn.body.statements : [fn.body];
        return _scope(() => scope(body, nested))
          ? (nested.get("") ?? { members: nested })
          : undefined;
      };
      const merge = (updates: Map<string, Shape>): boolean => {
        for (const [key, member] of updates) {
          const current = members.get(key);
          const value = current === undefined ? member : deepMerge(current, member);
          if (value === undefined) return false;
          members.set(key, value);
        }
        return true;
      };
      const isBlock = (fn: ts.Expression | undefined): fn is ts.Expression =>
        fn !== undefined && (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn));
      let shape: Shape | undefined;
      if (name === "keyFormatBang") {
        builder.keyFormatter = literalKeyFormatter(args);
        if (builder.keyFormatter === undefined) return false;
        continue;
      } else if (name === "deepFormatKeysBang") {
        const value = literalDeepFormatKeys(args);
        if (value === undefined) return false;
        builder.deepFormatKeys = value;
        continue;
      } else if (name === "cacheBang" || name === "cacheIfBang" || name === "cacheRootBang") {
        const fn = args.at(-1);
        cachedRoot = name === "cacheRootBang";
        if (!isBlock(fn) || (cachedRoot && (!root || members.size > 0))) return false;
        const cached = block(fn);
        if (cached === undefined) return false;
        if ("members" in cached) {
          if (!merge(cached.members)) return false;
          continue;
        }
        if (members.size > 0) return false;
        members.set("", cached);
        continue;
      } else if (name === "extractBang" || (name === "call" && !isBlock(args[1]))) {
        const [object, ...keys] = args;
        const found = object && extracted(object, keys);
        if (found === undefined || !("members" in found)) return false;
        for (const [key, member] of found.members) members.set(key, member);
        continue;
      } else if (name === "partialBang") {
        const [first, second] = args;
        const options = first && ts.isObjectLiteralExpression(first) ? first : undefined;
        const named = options ? literalOption(options, "partial") : first;
        if (options === undefined && second !== undefined && !ts.isObjectLiteralExpression(second))
          return false;
        if (literalOption(options ?? second, "collection") !== undefined) {
          if (literalOption(options ?? second, "as") === undefined || members.size > 0)
            return false;
          const element = _scope(() => partial(named));
          if (element === undefined) return false;
          members.set("", { items: element });
          continue;
        }
        const found = partial(named);
        if (found === undefined || !("members" in found)) return false;
        for (const [key, member] of found.members) members.set(key, member);
        continue;
      } else if (name === "arrayBang" || name === "call") {
        const [collection, second, ...keys] = args;
        if (collection === undefined || members.size > 0) return false;
        if (second === undefined) {
          const type = checker.getNonNullableType(checker.getTypeAtLocation(collection));
          if (!checker.isArrayType(type)) return false;
          shape = {
            items: _formatKeys({
              type: checker.getTypeArguments(type as ts.TypeReference)[0],
              node: collection,
            }),
          };
        } else if (ts.isObjectLiteralExpression(second) && keys.length === 0) {
          const named = second.properties.map((p) => propertyName(p.name));
          if (named.includes(undefined) || !named.includes("partial") || !named.includes("as")) {
            return false;
          }
          const element = _scope(() => partial(literalOption(second, "partial")));
          shape = element && { items: element };
        } else if (ts.isStringLiteral(second)) {
          shape = extracted(collection, [second, ...keys]);
        } else if (keys.length === 0) {
          const element = block(second);
          shape = element && { items: element };
        }
        if (shape === undefined || !("items" in shape)) return false;
        members.set("", shape);
        continue;
      } else if (name === "mergeBang") {
        const [object] = args;
        if (object === undefined || args.length !== 1) return false;
        const type = checker.getTypeAtLocation(object);
        if (checker.getNonNullableType(type) !== type) return false;
        if (checker.isArrayType(type)) {
          if (members.size > 0) return false;
          members.set("", {
            items: _formatKeys({
              type: checker.getTypeArguments(type as ts.TypeReference)[0],
              node: object,
            }),
          });
          continue;
        }
        const merged = hash(
          type,
          object,
          builder.deepFormatKeys ? builder.keyFormatter : undefined,
        );
        if (merged === undefined) return false;
        if (!merge(merged)) return false;
        continue;
      } else if (name.endsWith("Bang")) {
        return false;
      } else if (args.length === 1) {
        const [value] = args;
        shape =
          ts.isArrowFunction(value) || ts.isFunctionExpression(value)
            ? block(value)
            : _formatKeys({ type: checker.getTypeAtLocation(value), node: value });
      } else if (args.length === 2 && ts.isObjectLiteralExpression(args[1])) {
        const named = args[1].properties.map((p) => propertyName(p.name));
        if (named.includes(undefined) || !named.includes("partial") || !named.includes("as")) {
          return false;
        }
        const type = settled(checker, checker.getTypeAtLocation(args[0]));
        if (!(type.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection))) return false;
        const element = _scope(() => partial(literalOption(args[1], "partial")));
        const collection =
          checker.isArrayType(type) ||
          checker.isTupleType(type) ||
          (type.getProperty("map") && type.getProperty("count"));
        shape = element && (collection ? { items: element } : element);
      } else if (args.length === 2) {
        const element = block(args[1]);
        shape = element && { items: element };
      }
      if (shape === undefined) return false;
      members.set(_key(name), shape);
    }
    return true;
  };
  const members = new Map<string, Shape>();
  if (!scope(render.body.statements, members, depth === 0)) return undefined;
  return members.get("") ?? { members };
}

function literalOption(
  options: ts.Expression | undefined,
  name: string,
): ts.Expression | undefined {
  if (options === undefined || !ts.isObjectLiteralExpression(options)) return undefined;
  const prop = options.properties.find(
    (member) =>
      (ts.isPropertyAssignment(member) || ts.isShorthandPropertyAssignment(member)) &&
      propertyName(member.name) === name,
  );
  return prop && ts.isPropertyAssignment(prop)
    ? prop.initializer
    : prop && ts.isShorthandPropertyAssignment(prop)
      ? prop.name
      : undefined;
}

function keyFormatted(program: ts.Program): boolean {
  const formats = new Set(["keyFormat", "keyFormatBang", "deepFormatKeys", "deepFormatKeysBang"]);
  let globals = 0;
  let deepGlobals = 0;
  const literal = (node: ts.CallExpression, receiver: string, name: string): boolean => {
    const callee = node.expression as ts.PropertyAccessExpression;
    return (
      callee.name.text === name &&
      ts.isIdentifier(callee.expression) &&
      callee.expression.text === receiver &&
      (name.startsWith("deep")
        ? literalDeepFormatKeys(node.arguments)
        : literalKeyFormatter(node.arguments)) !== undefined
    );
  };
  const visit = (node: ts.Node): boolean => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      formats.has(node.expression.name.text)
    ) {
      if (literal(node, "Jbuilder", "keyFormat")) globals += 1;
      else if (literal(node, "Jbuilder", "deepFormatKeys")) deepGlobals += 1;
      else if (
        !literal(node, "json", "keyFormatBang") &&
        !literal(node, "json", "deepFormatKeysBang")
      )
        return true;
      if (globals > 1 || deepGlobals > 1) return true;
    }
    return ts.forEachChild(node, visit) === true;
  };
  return program
    .getSourceFiles()
    .some((f) => !f.isDeclarationFile && !f.fileName.includes("/node_modules/") && visit(f));
}

function globalKeyFormatter(program: ts.Program): KeyFormatter | undefined {
  let found: KeyFormatter | undefined;
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "Jbuilder" &&
      node.expression.name.text === "keyFormat"
    ) {
      found = literalKeyFormatter(node.arguments);
    }
    ts.forEachChild(node, visit);
  };
  for (const f of program.getSourceFiles()) {
    if (!f.isDeclarationFile && !f.fileName.includes("/node_modules/")) visit(f);
  }
  return found;
}

function globalDeepFormatKeys(program: ts.Program): boolean {
  let found = false;
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "Jbuilder" &&
      node.expression.name.text === "deepFormatKeys"
    ) {
      found = literalDeepFormatKeys(node.arguments) ?? false;
    }
    ts.forEachChild(node, visit);
  };
  for (const f of program.getSourceFiles()) {
    if (!f.isDeclarationFile && !f.fileName.includes("/node_modules/")) visit(f);
  }
  return found;
}

function literalDeepFormatKeys(args: readonly ts.Expression[]): boolean | undefined {
  const [value] = args;
  if (args.length > 1) return undefined;
  if (value === undefined || value.kind === ts.SyntaxKind.TrueKeyword) return true;
  return value.kind === ts.SyntaxKind.FalseKeyword ? false : undefined;
}

function formatKeys(
  checker: ts.TypeChecker,
  type: ts.Type | undefined,
  schema: unknown,
  keyFormatter: KeyFormatter | undefined,
): unknown {
  if (schema === null || typeof schema !== "object") return schema;
  const node = schema as Record<string, unknown>;
  if (Array.isArray(schema) || node.$ref !== undefined) return schema;
  const body = type && checker.getNonNullableType(settled(checker, type));
  const mapped = body && collected(checker, body)?.value;
  if (!mapped && (body?.symbol?.flags ?? 0) & ts.SymbolFlags.Class) return schema;
  const arms = body?.isUnion() ? body.types : undefined;
  const inner = (at: ts.Type | undefined, value: unknown): unknown =>
    Array.isArray(value)
      ? value.map((arm) => formatKeys(checker, at, arm, keyFormatter))
      : formatKeys(checker, at, value, keyFormatter);
  const _key = (key: string): string => (keyFormatter ? keyFormatter.format(key) : key);
  const element =
    body && checker.isArrayType(body)
      ? checker.getTypeArguments(body as ts.TypeReference)[0]
      : mapped;
  const formatted: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "properties") {
      formatted[key] = Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([k, v]) => {
          const prop = body && !arms ? body.getProperty(k) : undefined;
          return [_key(k), inner(prop && checker.getTypeOfSymbol(prop), v)];
        }),
      );
    } else if (key === "required" && Array.isArray(value)) {
      formatted[key] = value.map((k) => _key(String(k)));
    } else if ((key === "items" || key === "prefixItems") && Array.isArray(value)) {
      const members =
        body && checker.isTupleType(body) ? checker.getTypeArguments(body as ts.TypeReference) : [];
      formatted[key] = value.map((member, index) => inner(members[index], member));
    } else if (key === "items") {
      formatted[key] = inner(element, value);
    } else if (key === "additionalProperties") {
      formatted[key] = inner(
        mapped ?? (body && !arms ? checker.getIndexInfosOfType(body)[0]?.type : undefined),
        value,
      );
    } else if (key === "anyOf" || key === "oneOf") {
      const real = arms?.filter(
        (arm) => !(arm.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)),
      );
      formatted[key] = inner(
        arms === undefined ? body : real?.length === 1 ? real[0] : undefined,
        value,
      );
    } else if (key === "prefixItems" || key === "allOf") {
      formatted[key] = inner(undefined, value);
    } else {
      formatted[key] = value;
    }
  }
  return formatted;
}

function literalKeyFormatter(args: readonly ts.Expression[]): KeyFormatter | undefined {
  const formats: unknown[] = [];
  for (const [index, arg] of args.entries()) {
    if (ts.isStringLiteral(arg)) {
      formats.push(arg.text);
      continue;
    }
    if (!ts.isObjectLiteralExpression(arg) || index !== args.length - 1) return undefined;
    const formatsWithOptions: Record<string, string | string[]> = {};
    for (const prop of arg.properties) {
      const func = ts.isPropertyAssignment(prop) ? propertyName(prop.name) : undefined;
      if (func === undefined) return undefined;
      const value = (prop as ts.PropertyAssignment).initializer;
      if (ts.isStringLiteral(value)) {
        formatsWithOptions[func] = value.text;
      } else if (ts.isArrayLiteralExpression(value) && value.elements.every(ts.isStringLiteral)) {
        formatsWithOptions[func] = value.elements.map((param) => (param as ts.StringLiteral).text);
      } else {
        return undefined;
      }
    }
    formats.push(formatsWithOptions);
  }
  return new KeyFormatter(...formats);
}

function settled(checker: ts.TypeChecker, type: ts.Type): ts.Type {
  return checker.getAwaitedType(type) ?? type;
}

function encoded(checker: ts.TypeChecker, type: ts.Type, depth = 0): ts.Type {
  const body = settled(checker, type);
  const json = depth > 8 ? undefined : asJson(checker, body);
  return json === undefined ? body : encoded(checker, json, depth + 1);
}

function asJson(checker: ts.TypeChecker, type: ts.Type): ts.Type | undefined {
  if (!(type.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection))) return undefined;
  if (isTime(type)) return checker.getStringType();
  const method = type.getProperty("asJson");
  const signature = method && checker.getTypeOfSymbol(method).getCallSignatures()[0];
  if (signature === undefined || signature.typeParameters !== undefined) return undefined;
  const json = signature.getReturnType();
  const untyped = ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Never;
  return json.flags & untyped ? undefined : json;
}

function isTime(type: ts.Type): boolean {
  const symbol = type.getSymbol();
  return (
    symbol !== undefined &&
    TIMES.has(symbol.name) &&
    (symbol.declarations ?? []).some((declaration) =>
      /\/date\/(?:lib|dist)\//.test(declaration.getSourceFile().fileName.replace(/\\/g, "/")),
    )
  );
}

function collected(
  checker: ts.TypeChecker,
  type: ts.Type,
): { value: ts.Type; keyed: boolean } | undefined {
  const library = (klass: ts.Type, depth = 0): string | undefined => {
    if (depth > 8 || !(klass.flags & ts.TypeFlags.Object)) return undefined;
    const symbol = klass.getSymbol();
    if (symbol !== undefined && /^(?:Readonly)?(?:Map|Set)$/.test(symbol.name)) {
      const declared = (symbol.declarations ?? []).some((declaration) =>
        /\/lib\.[^/]+\.d\.ts$/.test(declaration.getSourceFile().fileName.replace(/\\/g, "/")),
      );
      if (declared) return symbol.name;
    }
    const target = (klass as ts.TypeReference).target ?? klass;
    if (!(target.objectFlags & (ts.ObjectFlags.Class | ts.ObjectFlags.Interface))) return undefined;
    for (const base of checker.getBaseTypes(target) ?? []) {
      const found = library(base, depth + 1);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  const name = library(type);
  if (name === undefined) return undefined;
  const keyed = name.endsWith("Map");
  const signature = (method: string): ts.Signature | undefined => {
    const symbol = type.getProperty(method);
    return symbol && checker.getTypeOfSymbol(symbol).getCallSignatures()[0];
  };
  const stored = signature(keyed ? "set" : "add")?.getParameters()[keyed ? 1 : 0];
  const values = signature("values")?.getReturnType();
  const value = stored
    ? checker.getTypeOfSymbol(stored)
    : values && checker.getTypeArguments(values as ts.TypeReference)[0];
  return value && { value, keyed };
}

function serialized(checker: ts.TypeChecker, type: ts.Type): ts.Symbol[] {
  const hidden = ts.ModifierFlags.Private | ts.ModifierFlags.Protected;
  return checker.getPropertiesOfType(type).filter((prop) => {
    if (prop.flags & ts.SymbolFlags.Method) return false;
    const member = checker.getNonNullableType(checker.getTypeOfSymbol(prop));
    if (member.getCallSignatures().length > 0) return false;
    return !(prop.declarations ?? []).some(
      (declaration) =>
        ts.isClassLike(declaration.parent) &&
        (prop.flags & ts.SymbolFlags.Accessor ||
          ts.getCombinedModifierFlags(declaration) & hidden ||
          (ts.isPropertyDeclaration(declaration) && ts.isPrivateIdentifier(declaration.name))),
    );
  });
}

function contained(
  checker: ts.TypeChecker,
  type: ts.Type,
  bound?: ReadonlyMap<string, ts.Type>,
): ts.Type[] {
  const held = collected(checker, type);
  if (held !== undefined) return [held.value];
  return [
    ...serialized(checker, type).map(
      (prop) => bound?.get(prop.name) ?? checker.getTypeOfSymbol(prop),
    ),
    ...checker.getIndexInfosOfType(type).map((info) => info.type),
  ];
}

function expands(checker: ts.TypeChecker, type: ts.Type): boolean {
  const inner = (each: ts.Type): boolean => isModel(each) || expands(checker, each);
  if (type.flags & ts.TypeFlags.EnumLike) return true;
  if (type.isUnion()) return type.aliasSymbol !== undefined || type.types.some(inner);
  if (type.isIntersection()) return type.types.some(inner);
  if (checker.isArrayType(type) || checker.isTupleType(type)) {
    return checker.getTypeArguments(type as ts.TypeReference).some(inner);
  }
  if (!(type.flags & ts.TypeFlags.Object)) return false;
  if ((type as ts.ObjectType).objectFlags & ts.ObjectFlags.Mapped) {
    const declared = type.aliasSymbol?.declarations?.[0].getSourceFile().fileName;
    return declared === undefined || /\/lib\.[^/]+\.d\.ts$/.test(declared);
  }
  return (
    type.symbol?.escapedName === ts.InternalSymbolName.Type &&
    type.getCallSignatures().length + type.getConstructSignatures().length === 0
  );
}

function shaped(checker: ts.TypeChecker, root: ts.Type): boolean {
  const seen = new Set<ts.Type>();
  const parents = new Set<ts.Type>();
  const nested = (type: ts.Type, member: boolean): boolean => {
    const inner = (types: readonly ts.Type[], within = member): boolean =>
      types.some((each) => visit(each, within));
    if (type.isUnionOrIntersection()) return inner(type.types);
    if (checker.isArrayType(type) || checker.isTupleType(type)) {
      return inner(checker.getTypeArguments(type as ts.TypeReference));
    }
    if ((type as ts.ObjectType).objectFlags & ts.ObjectFlags.Mapped) {
      if (member) return inner(contained(checker, type));
      const values = checker.getIndexInfosOfType(type).map((info) => info.type);
      return values.length === 0 || inner(values);
    }
    const name = type.symbol?.escapedName;
    if (name === ts.InternalSymbolName.Class) return !member;
    const literal = name === ts.InternalSymbolName.Object || name === ts.InternalSymbolName.Type;
    if (!literal && (!isModel(type) || type.getProperty("asJson"))) return false;
    return inner(contained(checker, type), true);
  };
  const visit = (rendered: ts.Type, member: boolean): boolean => {
    const type = encoded(checker, rendered);
    if (type !== settled(checker, rendered) || parents.has(type)) return true;
    if (!(type.flags & ts.TypeFlags.Object) && !type.isUnionOrIntersection()) return false;
    if (collected(checker, type) !== undefined) return true;
    if (seen.has(type)) return false;
    seen.add(type);
    parents.add(type);
    const found = nested(type, member);
    parents.delete(type);
    return found;
  };
  return visit(root, false);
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
  type = encoded(checker, type);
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
  return isModel(type) && collected(checker, type) === undefined
    ? { name: type.symbol.name, type, array }
    : undefined;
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
      const inner = encoded(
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
      const held = collected(checker, inner);
      if (held !== undefined) {
        visit(held.value, depth + 1);
        continue;
      }
      if (inner.symbol?.declarations?.some((d) => d.getSourceFile().isDeclarationFile)) continue;
      for (const prop of checker.getPropertiesOfType(inner)) {
        visit(checker.getTypeOfSymbol(prop), depth + 1);
      }
      for (const info of checker.getIndexInfosOfType(inner)) visit(info.type, depth + 1);
    }
  };
  const held = collected(checker, root);
  if (held !== undefined) {
    visit(held.value, 1);
  } else if (root.flags & ts.TypeFlags.Object) {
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

function untypedModel(
  checker: ts.TypeChecker,
  root: ts.Type,
  bound?: ReadonlyMap<string, ts.Type>,
): ts.Type | undefined {
  const seen = new Set<ts.Type>();
  const first = (types: readonly ts.Type[], depth: number): ts.Type | undefined => {
    for (const type of types) {
      const found = visit(type, depth);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  const visit = (rendered: ts.Type, depth: number): ts.Type | undefined => {
    const type = encoded(checker, rendered);
    if (depth > 32 || seen.has(type)) return undefined;
    seen.add(type);
    const method = type.isUnion() ? undefined : type.getProperty("asJson");
    const signature = method && checker.getTypeOfSymbol(method).getCallSignatures()[0];
    if (signature?.typeParameters !== undefined) return undefined;
    if (type.isUnionOrIntersection()) return first(type.types, depth);
    if (!(type.flags & ts.TypeFlags.Object)) return undefined;
    if (checker.isArrayType(type) || checker.isTupleType(type)) {
      return first(checker.getTypeArguments(type as ts.TypeReference), depth + 1);
    }
    if (extendsModel(checker, type)) return type;
    const declarations = type.getSymbol()?.declarations ?? [];
    const mapped = (type as ts.ObjectType).objectFlags & ts.ObjectFlags.Mapped;
    if (
      !mapped &&
      collected(checker, type) === undefined &&
      declarations.some((declaration) => declaration.getSourceFile().isDeclarationFile)
    ) {
      return undefined;
    }
    return first(contained(checker, type, depth === 0 ? bound : undefined), depth + 1);
  };
  return visit(root, 0);
}

function extendsModel(checker: ts.TypeChecker, type: ts.Type, depth = 0): boolean {
  const symbol = type.getSymbol();
  const declared = (symbol?.declarations ?? []).some((declaration) =>
    /\/activemodel\/(?:lib|dist)\//.test(declaration.getSourceFile().fileName.replace(/\\/g, "/")),
  );
  if (declared && symbol!.name === "Model") return true;
  if (depth > 8 || !(type.flags & ts.TypeFlags.Object)) return false;
  const target = (type as ts.TypeReference).target ?? type;
  if (!(target.objectFlags & (ts.ObjectFlags.Class | ts.ObjectFlags.Interface))) return false;
  return (checker.getBaseTypes(target) ?? []).some((base) =>
    extendsModel(checker, base, depth + 1),
  );
}

function untypedReason(checker: ts.TypeChecker, model: ts.Type): string {
  const name = model.symbol.name;
  const method = model.getProperty("asJson");
  const signature = method && checker.getTypeOfSymbol(method).getCallSignatures()[0];
  return signature === undefined
    ? `Object#asJson serializes the instance variables of ${name}, which its type does not name; declare asJson on ${name}`
    : `${name}#asJson is declared to return ${checker.typeToString(signature.getReturnType())}`;
}

function unencoded(checker: ts.TypeChecker, render: Render): Render[] {
  const body = settled(checker, render.type);
  const arms = body.isUnion() ? body.types : [body];
  const isString = (arm: ts.Type): boolean =>
    arm.isIntersection() ? arm.types.some(isString) : (arm.flags & ts.TypeFlags.StringLike) !== 0;
  const kept = arms.filter((arm) => !isString(arm));
  if (kept.length === arms.length) return [render];
  const nullish = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
  if (kept.every((arm) => arm.flags & nullish)) return [];
  const { getUnionType } = checker as ts.TypeChecker & {
    getUnionType(types: readonly ts.Type[]): ts.Type;
  };
  const present = kept.filter((arm) => !(arm.flags & ts.TypeFlags.Undefined));
  return [{ ...render, type: getUnionType(present) }];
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
): { shape: string | undefined; keys: Set<string>; required: boolean; binary: string[][] } {
  const keys = new Set<string>();
  const binary: string[][] = [];
  let required = false;
  let reached = new Set<string>();
  const active = new Set<ts.Node>([method]);
  type Alternative = Map<string, string[]>;
  type Part = Alternative[] | undefined;
  const leaf = (key: string | undefined, shape: string): Part => [new Map([[key ?? "", [shape]]])];
  const all = (parts: Part[]): Part =>
    parts.reduce<Part>((left, right) => {
      if (right === undefined) return left;
      if (left === undefined) return right;
      return left.flatMap((one) =>
        right.map((other) => {
          const merged = new Map(one);
          for (const [key, shapes] of other) {
            merged.set(key, [...new Set([...(merged.get(key) ?? []), ...shapes])]);
          }
          return merged;
        }),
      );
    }, undefined);
  const any = (parts: Part[]): Part => {
    const found = parts.filter((part) => part !== undefined).flat();
    return found.length === 0 ? undefined : found;
  };
  const joined = (shapes: string[]): string => {
    if (shapes.length === 1) return shapes[0];
    const members = new Map<string, string>();
    for (const shape of [...shapes].sort((a, b) => b.length - a.length)) {
      const split = topLevelMembers(shape);
      if (split === undefined) return shapes.map((one) => `(${one})`).join(" & ");
      for (const member of split) {
        const name = /^"(?:[^"\\]|\\.)*"/.exec(member)![0];
        if (!members.has(name) || !member.startsWith(`${name}?:`)) {
          if (!members.has(name) || members.get(name)!.startsWith(`${name}?:`)) {
            members.set(name, member);
          }
        }
      }
    }
    return `{ ${[...members.values()].join("; ")} }`;
  };
  const render = (alternative: Alternative): string => {
    const keyed = [...alternative]
      .filter(([key]) => key !== "")
      .map(([key, shapes]) => `${JSON.stringify(key)}: ${joined(shapes)}`);
    const parts = [
      ...(keyed.length > 0 ? [`{ ${keyed.join("; ")} }`] : []),
      ...(alternative.get("") ?? []),
    ];
    return joined(parts);
  };
  const returns = (node: ts.Statement): boolean =>
    ts.isReturnStatement(node) ||
    ts.isThrowStatement(node) ||
    (ts.isBlock(node) && node.statements.length > 0 && returns(node.statements.at(-1)!));
  const sequence = (statements: readonly ts.Statement[]): Part => {
    const parts: Part[] = [];
    for (const [index, statement] of statements.entries()) {
      if (
        ts.isIfStatement(statement) &&
        !statement.elseStatement &&
        returns(statement.thenStatement)
      ) {
        const rest = sequence(statements.slice(index + 1));
        parts.push(visit(statement.expression), any([visit(statement.thenStatement), rest]));
        return all(parts);
      }
      parts.push(visit(statement));
    }
    return all(parts);
  };
  const visit = (node: ts.Node): Part => {
    if (ts.isFunctionLike(node) && !ts.isArrowFunction(node)) return undefined;
    if (ts.isBlock(node)) return sequence(node.statements);
    if (ts.isIfStatement(node)) {
      return all([
        visit(node.expression),
        any([visit(node.thenStatement), node.elseStatement && visit(node.elseStatement)]),
      ]);
    }
    if (ts.isConditionalExpression(node)) {
      return all([visit(node.condition), any([visit(node.whenTrue), visit(node.whenFalse)])]);
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const callee = node.expression;
      let receiver: ts.Expression = callee.expression;
      if (ts.isIdentifier(receiver)) {
        const declaration = checker.getSymbolAtLocation(receiver)?.valueDeclaration;
        if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer) {
          receiver = declaration.initializer;
        }
      }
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
        return leaf(key, "Record<string, unknown>");
      }
      if (callee.name.text === "permit") {
        const shape = paramsShape(
          checker,
          checker.getTypeAtLocation(node),
          node,
          key === undefined ? [] : [key],
          binary,
        );
        if (shape !== undefined) {
          if (key !== undefined) keys.add(key);
          required ||= key !== undefined;
          const fetched = new Set([
            ...reached,
            ...nestedRequired(checker, node).map(([head]) => head),
            ...(key !== undefined && ts.isCallExpression(receiver)
              ? nestedRequired(checker, receiver).map(([head]) => head)
              : []),
          ]);
          let marked = shape;
          for (const name of fetched) {
            const optional = `${JSON.stringify(name)}?:`;
            if (!marked.includes(optional)) continue;
            marked = marked.replace(optional, `${JSON.stringify(name)}:`);
            required = true;
          }
          for (const arg of key === undefined ? node.arguments : []) {
            if (ts.isStringLiteralLike(arg)) keys.add(arg.text);
            if (!ts.isObjectLiteralExpression(arg)) continue;
            for (const prop of arg.properties) {
              if (prop.name !== undefined)
                keys.add(prop.name.getText().replace(/^["']|["']$/g, ""));
            }
          }
          return leaf(key, marked);
        }
      }
      const helper =
        receiver.kind === ts.SyntaxKind.ThisKeyword
          ? checker.getSymbolAtLocation(callee)?.valueDeclaration
          : undefined;
      if (helper && ts.isMethodDeclaration(helper) && helper.body && !active.has(helper)) {
        active.add(helper);
        const outer = reached;
        reached = new Set([...outer, ...nestedRequired(checker, node).map(([head]) => head)]);
        const part = visit(helper.body);
        reached = outer;
        active.delete(helper);
        return part;
      }
    }
    const parts: Part[] = [];
    ts.forEachChild(node, (child) => {
      parts.push(visit(child));
    });
    return all(parts);
  };
  const found = method.body ? visit(method.body) : undefined;
  const shapes = [...new Set((found ?? []).map(render))];
  return {
    shape: shapes.length <= 1 ? shapes[0] : shapes.map((shape) => `(${shape})`).join(" | "),
    keys,
    required,
    binary,
  };
}

function topLevelMembers(shape: string): string[] | undefined {
  if (!shape.startsWith("{ ") || !shape.endsWith(" }")) return undefined;
  const body = shape.slice(2, -2);
  const members: string[] = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const char = body[i];
    if (quoted) {
      if (char === "\\") i++;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if ("{([<".includes(char)) depth++;
    else if ("})]>".includes(char)) depth--;
    else if (depth === 0 && body.startsWith("; ", i)) {
      members.push(body.slice(start, i));
      start = i + 2;
    }
    if (depth < 0) return undefined;
  }
  members.push(body.slice(start));
  return members.every((member) => member.startsWith('"')) ? members : undefined;
}

function paramsShape(
  checker: ts.TypeChecker,
  type: ts.Type,
  node: ts.Node,
  path: string[] = [],
  binary: string[][] = [],
): string | undefined {
  if (checker.isArrayType(type)) {
    const element = checker.getTypeArguments(type as ts.TypeReference)[0];
    const inner = paramsShape(checker, element, node, [...path, "[]"], binary);
    return inner === undefined ? undefined : `(${inner})[]`;
  }
  if (type.isUnion()) {
    const arms = type.types.map((arm) => paramsShape(checker, arm, node, path, binary));
    return arms.some((arm) => arm === undefined) ? undefined : arms.join(" | ");
  }
  if (type.symbol?.name !== "Parameters" || !(type.flags & ts.TypeFlags.Object)) return undefined;
  const [shape] = checker.getTypeArguments(type as ts.TypeReference);
  if (!shape) return undefined;
  const members = shape.getProperties().map((prop) => {
    const propType = checker.getTypeOfSymbol(prop);
    const at = [...path, prop.name];
    const text =
      paramsShape(checker, propType, node, at, binary) ??
      uploadShape(checker, propType, at, binary) ??
      checker.typeToString(propType, node, SCOPED);
    return `${JSON.stringify(prop.name)}?: ${text}`;
  });
  return `{ ${members.join("; ")} }`;
}

function uploadMember(
  checker: ts.TypeChecker,
  read: ts.CallExpression,
  key: string,
  binary: string[][],
): string | undefined {
  if (!ts.isPropertyAccessExpression(read.expression)) return undefined;
  const params = checker.getTypeAtLocation(read.expression.expression);
  if (params.symbol?.name !== "Parameters" || !(params.flags & ts.TypeFlags.Object)) {
    return undefined;
  }
  const [shape] = checker.getTypeArguments(params as ts.TypeReference);
  const prop = shape?.getProperty(key);
  return prop ? uploadShape(checker, checker.getTypeOfSymbol(prop), [key], binary) : undefined;
}

function hashMember(
  checker: ts.TypeChecker,
  read: ts.CallExpression,
  key: string,
  required: readonly string[][],
): string | undefined {
  if (!ts.isPropertyAccessExpression(read.expression)) return undefined;
  const params = checker.getTypeAtLocation(read.expression.expression);
  if (params.symbol?.name !== "Parameters" || !(params.flags & ts.TypeFlags.Object)) {
    return undefined;
  }
  const [shape] = checker.getTypeArguments(params as ts.TypeReference);
  const prop = shape?.getProperty(key);
  if (!prop) return undefined;
  const type = checker.getTypeOfSymbol(prop);
  return optionalMembers(checker, type, read, required) ?? checker.typeToString(type, read, SCOPED);
}

function nestedRequired(checker: ts.TypeChecker, read: ts.CallExpression): string[][] {
  const required: string[][] = [];
  const inner = (receiver: ts.Node, path: readonly string[] = [], depth = 0): void => {
    const access = receiver.parent;
    if (!ts.isPropertyAccessExpression(access) || access.expression !== receiver) return;
    const call = access.parent;
    if (!ts.isCallExpression(call) || call.expression !== access) return;
    const [key] = call.arguments;
    if (key === undefined || !ts.isStringLiteralLike(key)) return;
    const name = access.name.text;
    if (name === "require" || (name === "fetch" && call.arguments.length === 1)) {
      required.push([...path, key.text]);
      if (depth < 8) inner(call, [...path, key.text], depth + 1);
    }
  };
  inner(read);
  const declaration = read.parent;
  if (ts.isVariableDeclaration(declaration) && ts.isIdentifier(declaration.name)) {
    const binding = checker.getSymbolAtLocation(declaration.name);
    let scope: ts.Node = declaration;
    while (scope.parent && !ts.isFunctionLike(scope)) scope = scope.parent;
    const visit = (node: ts.Node): void => {
      if (
        ts.isIdentifier(node) &&
        node !== declaration.name &&
        checker.getSymbolAtLocation(node) === binding
      ) {
        inner(node);
      }
      ts.forEachChild(node, visit);
    };
    visit(scope);
  }
  return required;
}

function findRaw(checker: ts.TypeChecker, method: ts.MethodDeclaration): RawRead | undefined {
  const helpers = new Set<ts.MethodDeclaration>([method]);
  let found: RawRead | undefined;
  const visit = (node: ts.Node): void => {
    if (found !== undefined || (ts.isFunctionLike(node) && !ts.isArrowFunction(node))) return;
    if (
      ts.isPropertyAccessExpression(node) &&
      (node.name.text === "body" || node.name.text === "rawPost") &&
      (ts.isIdentifier(node.expression)
        ? node.expression
        : ts.isPropertyAccessExpression(node.expression)
          ? node.expression.name
          : undefined
      )?.text === "request"
    ) {
      found = rawRead(checker, node);
      return;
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
  return found;
}

function rawRead(checker: ts.TypeChecker, read: ts.Node, depth = 0): RawRead {
  let node: ts.Node = read;
  while (node.parent && !ts.isStatement(node.parent)) {
    node = node.parent;
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "parse" &&
      checker.getSymbolAtLocation(node.expression.expression)?.name === "JSON" &&
      node.arguments[0] !== undefined &&
      node.arguments[0].pos <= read.pos &&
      read.end <= node.arguments[0].end
    ) {
      let parsed: ts.Node = node;
      while (ts.isParenthesizedExpression(parsed.parent)) parsed = parsed.parent;
      const outer = parsed.parent;
      const declared =
        ts.isAsExpression(outer) || ts.isSatisfiesExpression(outer)
          ? outer.type
          : ts.isVariableDeclaration(outer)
            ? outer.type
            : undefined;
      if (declared === undefined) return { json: true, node };
      const type = checker.getTypeFromTypeNode(declared);
      return type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)
        ? { json: true, node }
        : { json: true, type, node: declared };
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && depth < 4) {
      const name = node.name;
      const binding = checker.getSymbolAtLocation(name);
      let scope: ts.Node = node;
      while (scope.parent && !ts.isFunctionLike(scope)) scope = scope.parent;
      let found: RawRead | undefined = undefined;
      const visit = (inner: ts.Node): void => {
        if (found?.json) return;
        if (
          ts.isIdentifier(inner) &&
          inner !== name &&
          checker.getSymbolAtLocation(inner) === binding
        ) {
          const use = rawRead(checker, inner, depth + 1);
          if (use?.json) found = use;
        }
        ts.forEachChild(inner, visit);
      };
      visit(scope);
      if (found) return found;
    }
  }
  return { json: false, node: read };
}

function uploadShape(
  checker: ts.TypeChecker,
  type: ts.Type,
  path: string[],
  binary: string[][],
): string | undefined {
  const arms = type.isUnion()
    ? type.types.filter((arm) => !(arm.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)))
    : [type];
  if (arms.length !== 1) return undefined;
  const [arm] = arms;
  if (checker.isArrayType(arm)) {
    const element = checker.getTypeArguments(arm as ts.TypeReference)[0];
    const inner = uploadShape(checker, element, [...path, "[]"], binary);
    return inner === undefined ? undefined : `${inner}[]`;
  }
  if (arm.symbol?.name !== "UploadedFile") return undefined;
  binary.push(path);
  return "string";
}

function optionalMembers(
  checker: ts.TypeChecker,
  type: ts.Type,
  node: ts.Node,
  required: readonly string[][] = [],
): string | undefined {
  const arms = type.isUnion()
    ? type.types.filter((arm) => !(arm.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)))
    : [type];
  if (arms.length !== 1) return undefined;
  const [arm] = arms;
  if (
    !(arm.flags & ts.TypeFlags.Object) ||
    !((arm as ts.ObjectType).objectFlags & ts.ObjectFlags.Anonymous) ||
    arm.getCallSignatures().length > 0
  ) {
    return undefined;
  }
  const props = checker.getPropertiesOfType(arm);
  if (props.length === 0) return undefined;
  const members = props.map((prop) => {
    const propType = checker.getTypeOfSymbol(prop);
    const below = required.filter(([head]) => head === prop.name).map(([, ...rest]) => rest);
    const text =
      optionalMembers(
        checker,
        propType,
        node,
        below.filter((rest) => rest.length > 0),
      ) ?? checker.typeToString(propType, node, SCOPED);
    return `${JSON.stringify(prop.name)}${below.length > 0 ? "" : "?"}: ${text}`;
  });
  return `{ ${members.join("; ")} }`;
}

function propertyName(name: ts.PropertyName | undefined): string | undefined {
  return name && (ts.isIdentifier(name) || ts.isStringLiteralLike(name)) ? name.text : undefined;
}

function binaryFormat(schema: unknown, paths: readonly string[][]): unknown {
  for (const path of paths) {
    let node = schema as { properties?: Record<string, unknown>; items?: unknown } | undefined;
    for (const key of path) {
      node = (key === "[]" ? node?.items : node?.properties?.[key]) as typeof node;
    }
    if (node !== undefined) Object.assign(node, { format: "binary" });
  }
  return schema;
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

const CONTROLLER_FILE = /\/app\/controllers\/(.+)-controller\.[cm]?[jt]s$/u;

function _prefixes(checker: ts.TypeChecker, klass: ts.ClassDeclaration): string[] {
  const localPrefixes = [controllerPath(klass)];
  const heritage = klass.heritageClauses?.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword);
  let symbol = heritage && checker.getSymbolAtLocation(heritage.types[0].expression);
  if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
  const superclass = symbol?.valueDeclaration;
  if (superclass === undefined || !ts.isClassDeclaration(superclass)) return localPrefixes;
  if (isAbstract(superclass)) return localPrefixes;
  return [...localPrefixes, ..._prefixes(checker, superclass)];
}

function isAbstract(klass: ts.ClassDeclaration): boolean {
  const frameworkBase = !CONTROLLER_FILE.test(klass.getSourceFile().fileName);
  if (frameworkBase) return true;
  const isAbstractBang = (statement: ts.Statement, receiver: (node: ts.Expression) => boolean) =>
    ts.isExpressionStatement(statement) &&
    ts.isCallExpression(statement.expression) &&
    ts.isPropertyAccessExpression(statement.expression.expression) &&
    statement.expression.expression.name.text === "abstractBang" &&
    receiver(statement.expression.expression.expression);
  const inStaticBlock = klass.members.some(
    (member) =>
      ts.isClassStaticBlockDeclaration(member) &&
      member.body.statements.some((statement) =>
        isAbstractBang(statement, (node) => node.kind === ts.SyntaxKind.ThisKeyword),
      ),
  );
  return (
    inStaticBlock ||
    klass
      .getSourceFile()
      .statements.some((statement) =>
        isAbstractBang(
          statement,
          (node) => ts.isIdentifier(node) && node.text === klass.name?.text,
        ),
      )
  );
}

function controllerPath(klass: ts.ClassDeclaration): string {
  const file = CONTROLLER_FILE.exec(klass.getSourceFile().fileName)?.[1];
  return file ?? dasherize(underscore(klass.name!.text.replace(/Controller$/u, "")));
}

function findRenders(
  checker: ts.TypeChecker,
  method: ts.FunctionLikeDeclaration,
  where: string,
  warnings: string[],
  sites: Map<string, ts.Node[]> = new Map(),
  bare: Map<string, boolean> = new Map(),
  views: { view: string; status: string; at?: ts.Node }[] = [],
  action?: string,
): Map<string, Render[]> {
  const renders = new Map<string, Render[]>();
  const helpers = new Set<ts.FunctionLikeDeclaration>([method]);
  const active = new Set<ts.FunctionLikeDeclaration>([method]);
  const bound = new Map<ts.Symbol, ts.Expression>();
  const formats = new Set<string>();
  let site: ts.Node | undefined;
  let format: string | undefined;
  const argumentOf = (node: ts.Expression): ts.Expression | undefined => {
    const symbol = !ts.isIdentifier(node)
      ? undefined
      : ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node
        ? checker.getShorthandAssignmentValueSymbol(node.parent)
        : checker.getSymbolAtLocation(node);
    const argument = symbol && bound.get(symbol);
    return argument === undefined ? undefined : (argumentOf(argument) ?? argument);
  };
  const boundMembers = (json: ts.Expression): Map<string, ts.Type> | undefined => {
    if (!ts.isObjectLiteralExpression(json)) return undefined;
    const members = new Map<string, ts.Type>();
    for (const prop of json.properties) {
      const value = ts.isShorthandPropertyAssignment(prop)
        ? prop.name
        : ts.isPropertyAssignment(prop)
          ? prop.initializer
          : undefined;
      const name = prop.name && ts.isIdentifier(prop.name) ? prop.name.text : undefined;
      const argument = value && argumentOf(value);
      if (name === undefined || value === undefined || argument === undefined) continue;
      const literal = checker.getTypeAtLocation(argument);
      const type =
        literal.flags & (ts.TypeFlags.StringLiteral | ts.TypeFlags.NumberLiteral)
          ? checker.getBaseTypeOfLiteralType(literal)
          : literal;
      if (
        !(type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) &&
        checker.isTypeAssignableTo(type, checker.getTypeAtLocation(value))
      ) {
        members.set(name, type);
      }
    }
    return members.size === 0 ? undefined : members;
  };
  const sameMembers = (a?: Map<string, ts.Type>, b?: Map<string, ts.Type>): boolean =>
    a === b ||
    (a !== undefined &&
      b !== undefined &&
      a.size === b.size &&
      [...a].every(([key, type]) => b.get(key) === type));
  const statuses = (node: ts.Expression): string[] => {
    const argument = argumentOf(node);
    if (argument !== undefined) return statuses(argument);
    const codes = statusCodes(checker, node);
    const warning = `${where}: status ${node.getText()} is not a known status code`;
    if (codes.includes(INVALID) && !warnings.includes(warning)) {
      warnings.push(warning);
    }
    return [...new Set(codes.map((code) => (code === INVALID ? "default" : code)))];
  };
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && !ts.isArrowFunction(node)) return;
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
      node.expression.name.text === "respondTo"
    ) {
      for (const block of node.arguments) {
        if (!ts.isArrowFunction(block) && !ts.isFunctionExpression(block)) continue;
        const [collector] = block.parameters;
        const name = collector && ts.isIdentifier(collector.name) ? collector.name.text : undefined;
        const scoped = name !== undefined && !formats.has(name);
        if (scoped) formats.add(name);
        if (block.body) visit(block.body);
        if (scoped) formats.delete(name);
      }
      return;
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      formats.has(node.expression.expression.text)
    ) {
      const outer = format;
      format = node.expression.name.text;
      if (
        node.arguments.length === 0 &&
        action !== undefined &&
        (format === "json" || format === "any")
      )
        views.push({ view: action, status: "200" });
      ts.forEachChild(node, visit);
      format = outer;
      return;
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
      node.expression.name.text === "render" &&
      node.arguments.length > 0 &&
      (format === undefined || format === "json" || format === "any")
    ) {
      const [first, second] = node.arguments;
      const view = ts.isStringLiteralLike(first)
        ? first
        : (literalOption(first, "template") ?? literalOption(first, "action"));
      const given = ts.isStringLiteralLike(first)
        ? literalOption(second, "status")
        : literalOption(first, "status");
      if (view && ts.isStringLiteralLike(view)) {
        for (const status of given === undefined ? ["200"] : statuses(given)) {
          views.push({ view: view.text.replace(/^:/, ""), status, at: site ?? node });
        }
      }
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
      (node.expression.name.text === "head" || node.expression.name.text === "redirectTo")
    ) {
      const [first, second] = node.arguments;
      const head = node.expression.name.text === "head";
      const given = head
        ? first
        : (literalOption(first, "status") ?? literalOption(second, "status"));
      const codes = given === undefined ? [head ? "200" : "302"] : statuses(given);
      const location = !head || literalOption(second, "location") !== undefined;
      for (const status of codes) {
        sites.set(status, [...(sites.get(status) ?? []), site ?? node]);
        bare.set(status, bare.get(status) === true || location);
      }
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
      node.expression.name.text === "render" &&
      node.arguments.length > 0 &&
      ts.isObjectLiteralExpression(node.arguments[0])
    ) {
      let json: ts.Expression | undefined;
      let codes = ["200"];
      for (const prop of node.arguments[0].properties) {
        if (
          !(ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) ||
          !ts.isIdentifier(prop.name)
        ) {
          continue;
        }
        const value = ts.isPropertyAssignment(prop) ? prop.initializer : prop.name;
        if (prop.name.text === "json") json = value;
        if (prop.name.text === "status") codes = statuses(value);
      }
      if (format !== undefined && format !== "json" && format !== "any") {
        for (const status of codes) {
          sites.set(status, [...(sites.get(status) ?? []), site ?? node]);
          bare.set(status, bare.get(status) === true);
        }
      } else if (json) {
        const instances = instantiated(checker, checker.getTypeAtLocation(json), json, helpers);
        const members = boundMembers(json);
        for (const status of codes) {
          sites.set(status, [...(sites.get(status) ?? []), site ?? node]);
          const types = renders.get(status) ?? [];
          for (const type of instances) {
            if (
              !types.some((render) => render.type === type && sameMembers(render.members, members))
            ) {
              types.push({ type, node: json, members });
            }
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
      if (helper && ts.isMethodDeclaration(helper) && helper.body && !active.has(helper)) {
        helpers.add(helper);
        active.add(helper);
        const outer = site;
        const shadowed = new Map<ts.Symbol, ts.Expression | undefined>();
        helper.parameters.forEach((parameter, i) => {
          const symbol = checker.getSymbolAtLocation(parameter.name);
          const argument = node.arguments[i] ?? parameter.initializer;
          if (symbol === undefined || argument === undefined || parameter.dotDotDotToken) return;
          shadowed.set(symbol, bound.get(symbol));
          bound.set(symbol, argument);
        });
        site ??= node;
        ts.forEachChild(helper.body, visit);
        site = outer;
        for (const [symbol, argument] of shadowed) {
          if (argument === undefined) bound.delete(symbol);
          else bound.set(symbol, argument);
        }
        active.delete(helper);
      }
    }
    ts.forEachChild(node, visit);
  };
  if (method.body) {
    if (ts.isBlock(method.body)) ts.forEachChild(method.body, visit);
    else visit(method.body);
  }
  return renders;
}

function findRescues(
  checker: ts.TypeChecker,
  method: ts.MethodDeclaration,
): { handlers: ts.FunctionLikeDeclaration[]; coversNotFound: boolean } {
  const handlers: ts.FunctionLikeDeclaration[] = [];
  let coversNotFound = false;
  const chain = controllerChain(checker, method);
  const handlerOf = (node: ts.Expression): ts.FunctionLikeDeclaration | undefined => {
    if (ts.isStringLiteralLike(node)) return chainMethod(chain, node.text.replace(/^:/, ""));
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return node;
    if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) {
      let symbol = checker.getSymbolAtLocation(node);
      if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
      const declaration = symbol?.valueDeclaration;
      if (
        declaration &&
        (ts.isMethodDeclaration(declaration) || ts.isFunctionDeclaration(declaration)) &&
        declaration.body
      ) {
        return declaration;
      }
      const initializer =
        declaration && ts.isVariableDeclaration(declaration) ? declaration.initializer : undefined;
      return initializer &&
        (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))
        ? initializer
        : undefined;
    }
    return undefined;
  };
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && !ts.isArrowFunction(node) && !ts.isFunctionExpression(node)) {
      return;
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "rescueFrom"
    ) {
      for (const arg of node.arguments) {
        if (ts.isObjectLiteralExpression(arg)) {
          const option = arg.properties.find(
            (prop) => ts.isPropertyAssignment(prop) && propertyName(prop.name) === "with",
          );
          const handler =
            option && ts.isPropertyAssignment(option) ? handlerOf(option.initializer) : undefined;
          if (handler) handlers.push(handler);
        } else if (ts.isArrowFunction(arg) || ts.isFunctionExpression(arg)) {
          handlers.push(arg);
        } else if (ts.isStringLiteralLike(arg)) {
          coversNotFound ||= NOT_FOUND_NAMES.has(arg.text.replace(/^::/, ""));
        } else {
          coversNotFound ||= coversClass(checker, arg);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  for (const klass of chain) {
    for (const member of klass.members)
      if (ts.isClassStaticBlockDeclaration(member)) visit(member.body);
  }
  return { handlers, coversNotFound };
}

function coversClass(checker: ts.TypeChecker, node: ts.Expression): boolean {
  let symbol = checker.getSymbolAtLocation(node);
  if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
  const file = symbol?.valueDeclaration?.getSourceFile();
  return (
    symbol !== undefined &&
    file !== undefined &&
    NOT_FOUND_ANCESTORS.get(symbol.name)?.test(file.fileName.replace(/\\/g, "/")) === true
  );
}

function chainMethod(
  chain: readonly ts.ClassLikeDeclaration[],
  name: string,
): ts.MethodDeclaration | undefined {
  for (const klass of chain) {
    const found = klass.members.find(
      (member): member is ts.MethodDeclaration =>
        ts.isMethodDeclaration(member) &&
        !member.modifiers?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword) &&
        propertyName(member.name) === name &&
        member.body !== undefined,
    );
    if (found) return found;
  }
  return undefined;
}

function controllerChain(
  checker: ts.TypeChecker,
  method: ts.MethodDeclaration,
): ts.ClassLikeDeclaration[] {
  const chain: ts.ClassLikeDeclaration[] = [];
  for (
    let klass: ts.Node | undefined = method.parent;
    klass && ts.isClassLike(klass) && !chain.includes(klass) && chain.length < 16;
  ) {
    chain.push(klass);
    const base: ts.Expression | undefined = klass.heritageClauses?.find(
      (clause) => clause.token === ts.SyntaxKind.ExtendsKeyword,
    )?.types[0]?.expression;
    let symbol: ts.Symbol | undefined = base && checker.getSymbolAtLocation(base);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
    klass = symbol?.valueDeclaration;
  }
  return chain;
}

function raisesNotFound(checker: ts.TypeChecker, method: ts.MethodDeclaration): boolean {
  const helpers = new Set<ts.MethodDeclaration>([method]);
  const chain = controllerChain(checker, method);
  const action = propertyName(method.name);
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found || (ts.isFunctionLike(node) && !ts.isArrowFunction(node))) return;
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const name = node.expression.name.text;
      const [first] = node.arguments;
      const block =
        first !== undefined && checker.getTypeAtLocation(first).getCallSignatures().length > 0;
      if (LOOKUPS.has(name) && name !== "findBy" && !block) {
        const receiver = checker.getTypeAtLocation(node.expression.expression);
        const [construct] = receiver.getConstructSignatures();
        if (
          construct?.getReturnType().getProperty("isNewRecord") !== undefined ||
          isCollection(checker, receiver)
        ) {
          found = true;
          return;
        }
      }
      if (node.expression.expression.kind === ts.SyntaxKind.ThisKeyword) {
        const helper = checker.getSymbolAtLocation(node.expression)?.valueDeclaration;
        if (helper && ts.isMethodDeclaration(helper) && helper.body && !helpers.has(helper)) {
          helpers.add(helper);
          ts.forEachChild(helper.body, visit);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  for (const callback of beforeActions(chain, action)) {
    if (callback.body && !helpers.has(callback)) {
      helpers.add(callback);
      ts.forEachChild(callback.body, visit);
    }
  }
  if (method.body) ts.forEachChild(method.body, visit);
  return found;
}

function isCollection(checker: ts.TypeChecker, type: ts.Type, depth = 0): boolean {
  const declared = (symbol: ts.Symbol | undefined): boolean =>
    symbol !== undefined &&
    COLLECTIONS.has(symbol.name) &&
    (symbol.declarations ?? []).some((declaration) =>
      /\/activerecord\/(?:lib|dist)\//.test(
        declaration.getSourceFile().fileName.replace(/\\/g, "/"),
      ),
    );
  if (declared(type.aliasSymbol) || declared(type.getSymbol())) return true;
  if (depth > 8 || !(type.flags & ts.TypeFlags.Object)) return false;
  const target = (type as ts.TypeReference).target ?? type;
  if (!(target.objectFlags & (ts.ObjectFlags.Class | ts.ObjectFlags.Interface))) return false;
  return (checker.getBaseTypes(target) ?? []).some((base) =>
    isCollection(checker, base, depth + 1),
  );
}

function beforeActions(
  chain: readonly ts.ClassLikeDeclaration[],
  action: string | undefined,
): ts.MethodDeclaration[] {
  let found = new Set<string>();
  const listed = (options: ts.ObjectLiteralExpression, key: string): string[] | undefined => {
    const prop = options.properties.find(
      (member) => ts.isPropertyAssignment(member) && propertyName(member.name) === key,
    );
    if (!prop || !ts.isPropertyAssignment(prop)) return undefined;
    const value = prop.initializer;
    const items = ts.isArrayLiteralExpression(value) ? [...value.elements] : [value];
    return items.filter(ts.isStringLiteralLike).map((item) => item.text.replace(/^:/, ""));
  };
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && !ts.isArrowFunction(node)) return;
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      (BEFORE_ACTIONS.has(node.expression.name.text) ||
        node.expression.name.text === "skipBeforeAction")
    ) {
      const options = node.arguments.find(ts.isObjectLiteralExpression);
      const only = options && listed(options, "only");
      const except = options && listed(options, "except");
      const applies =
        action !== undefined &&
        (only === undefined || only.includes(action)) &&
        !(except ?? []).includes(action);
      const names = node.arguments
        .filter(ts.isStringLiteralLike)
        .map((arg) => arg.text.replace(/^:/, ""));
      const kind = node.expression.name.text;
      if (applies && kind === "skipBeforeAction") {
        for (const name of names) found.delete(name);
      } else if (applies) {
        const added = names.filter((name) => !found.has(name));
        found = new Set(
          kind === "prependBeforeAction" ? [...added, ...found] : [...found, ...added],
        );
      }
    }
    ts.forEachChild(node, visit);
  };
  for (const klass of [...chain].reverse()) {
    for (const member of klass.members)
      if (ts.isClassStaticBlockDeclaration(member)) visit(member.body);
  }
  return [...found]
    .map((name) => chainMethod(chain, name))
    .filter((callback): callback is ts.MethodDeclaration => callback !== undefined);
}

function instantiated(
  checker: ts.TypeChecker,
  type: ts.Type,
  node: ts.Node,
  helpers: ReadonlySet<ts.FunctionLikeDeclaration>,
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
  requestHeaders: Map<string, boolean>;
  responseHeaders: { name: string; at: ts.Node }[];
  unpermitted: string[];
} {
  const unpermitted: string[] = [];
  const params: { key: string | undefined; node: ts.CallExpression; read: string }[] = [];
  const requestHeaders = new Map<string, boolean>();
  const responseHeaders: { name: string; at: ts.Node }[] = [];
  const helpers = new Set<ts.MethodDeclaration>([method]);
  let site: ts.Node | undefined;
  const named = (node: ts.Node, name: string): boolean =>
    (ts.isIdentifier(node) && node.text === name) ||
    (ts.isPropertyAccessExpression(node) && node.name.text === name);
  const headersOf = (node: ts.Expression): string | undefined => {
    if (!ts.isPropertyAccessExpression(node) || node.name.text !== "headers") return undefined;
    if (named(node.expression, "request")) return "request";
    if (named(node.expression, "response")) return "response";
    return undefined;
  };
  const request = (name: string, node: ts.Node): void => {
    requestHeaders.set(name, requestHeaders.get(name) === true || rejectsAbsence(node));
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
        const keys =
          literal === undefined && node.arguments.length > 0
            ? literalKeys(checker, node.arguments[0])
            : undefined;
        for (const key of keys ?? [literal]) params.push({ key, node, read: callee.name.text });
      } else if (
        literal !== undefined &&
        (callee.name.text === "get" ||
          callee.name.text === "fetch" ||
          callee.name.text === "require") &&
        permitKeys(checker, callee.expression)?.has(literal) === false
      ) {
        unpermitted.push(literal);
      }
      const owner = headersOf(callee.expression);
      if (owner === "request" && literal !== undefined && callee.name.text !== "set") {
        request(literal, node);
      }
      if (owner === "response" && literal !== undefined && callee.name.text === "set") {
        responseHeaders.push({ name: literal, at: site ?? node });
      }
      if (callee.expression.kind === ts.SyntaxKind.ThisKeyword) {
        const helper = checker.getSymbolAtLocation(callee)?.valueDeclaration;
        if (helper && ts.isMethodDeclaration(helper) && helper.body && !helpers.has(helper)) {
          helpers.add(helper);
          const outer = site;
          site ??= node;
          ts.forEachChild(helper.body, visit);
          site = outer;
        }
      }
    }
    if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
      const owner = headersOf(node.expression);
      const assigned =
        ts.isBinaryExpression(node.parent) &&
        node.parent.left === node &&
        node.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken;
      if (owner === "request" && !assigned) request(node.argumentExpression.text, node);
      if (owner === "response" && assigned) {
        responseHeaders.push({ name: node.argumentExpression.text, at: site ?? node });
      }
    }
    ts.forEachChild(node, visit);
  };
  if (method.body) ts.forEachChild(method.body, visit);
  return { params, requestHeaders, responseHeaders, unpermitted };
}

function literalKeys(checker: ts.TypeChecker, node: ts.Expression): string[] | undefined {
  const type = checker.getTypeAtLocation(node);
  const members = type.isUnion() ? type.types : [type];
  if (members.every((member) => member.isStringLiteral())) {
    return members.map((member) => member.value);
  }
  const declaration = ts.isIdentifier(node)
    ? checker.getSymbolAtLocation(node)?.valueDeclaration
    : undefined;
  const fn = declaration && ts.isParameter(declaration) ? declaration.parent : undefined;
  if (
    fn === undefined ||
    fn.parameters[0] !== declaration ||
    !(ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) ||
    !ts.isCallExpression(fn.parent) ||
    !fn.parent.arguments.includes(fn) ||
    !ts.isPropertyAccessExpression(fn.parent.expression)
  ) {
    return undefined;
  }
  const list = fn.parent.expression.expression;
  if (!ts.isArrayLiteralExpression(list)) return undefined;
  const names = list.elements.map((element) =>
    ts.isStringLiteralLike(element) ? element.text : undefined,
  );
  return names.includes(undefined) ? undefined : (names as string[]);
}

function permitKeys(
  checker: ts.TypeChecker,
  node: ts.Expression,
  depth = 0,
): Set<string> | undefined {
  if (depth > 4) return undefined;
  while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) node = node.expression;
  if (ts.isIdentifier(node)) {
    const declaration = checker.getSymbolAtLocation(node)?.valueDeclaration;
    return declaration && ts.isVariableDeclaration(declaration) && declaration.initializer
      ? permitKeys(checker, declaration.initializer, depth + 1)
      : undefined;
  }
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) {
    return undefined;
  }
  if (node.expression.name.text === "permit") {
    const keys = new Set<string>();
    for (const arg of node.arguments) {
      if (ts.isStringLiteralLike(arg)) keys.add(arg.text);
      else if (ts.isObjectLiteralExpression(arg)) {
        for (const prop of arg.properties) {
          const name = propertyName(prop.name);
          if (name === undefined) return undefined;
          keys.add(name);
        }
      } else return undefined;
    }
    return keys;
  }
  if (node.expression.expression.kind !== ts.SyntaxKind.ThisKeyword) return undefined;
  const helper = checker.getSymbolAtLocation(node.expression)?.valueDeclaration;
  if (!helper || !ts.isMethodDeclaration(helper) || !helper.body) return undefined;
  let keys: Set<string> | undefined;
  let open = false;
  const visit = (inner: ts.Node): void => {
    if (ts.isFunctionLike(inner)) return;
    if (ts.isReturnStatement(inner) && inner.expression) {
      const returned = permitKeys(checker, inner.expression, depth + 1);
      if (returned === undefined) open = true;
      else keys = new Set([...(keys ?? []), ...returned]);
    }
    ts.forEachChild(inner, visit);
  };
  ts.forEachChild(helper.body, visit);
  return open ? undefined : keys;
}

function rejectsAbsence(node: ts.Node): boolean {
  let test = node;
  let negated = false;
  while (ts.isParenthesizedExpression(test.parent) || ts.isPrefixUnaryExpression(test.parent)) {
    if (ts.isPrefixUnaryExpression(test.parent)) {
      if (test.parent.operator !== ts.SyntaxKind.ExclamationToken) return false;
      negated = !negated;
    }
    test = test.parent;
  }
  const guard = test.parent;
  if (!negated || !ts.isIfStatement(guard) || guard.expression !== test) return false;
  let rejects = false;
  const visit = (inner: ts.Node): void => {
    if (ts.isReturnStatement(inner) || ts.isThrowStatement(inner)) rejects = true;
    if (!rejects) ts.forEachChild(inner, visit);
  };
  visit(guard.thenStatement);
  return rejects;
}

function precedes(header: ts.Node, render: ts.Node): boolean {
  if (header === render) return true;
  for (let at: ts.Node = header; at.parent; at = at.parent) {
    for (let inner: ts.Node | undefined = render; inner; inner = inner.parent) {
      if (inner === at.parent) return at.end <= render.getStart();
    }
  }
  return false;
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
    if (checker.isArrayType(type) || checker.isTupleType(type)) return "array";
    if (type.flags & ts.TypeFlags.Object) return "object";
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
  let column = "id";
  if (ts.isPropertyAssignment(outer.parent) && ts.isObjectLiteralExpression(outer.parent.parent)) {
    column = outer.parent.name.getText().replace(/^["']|["']$/g, "");
    call = outer.parent.parent.parent;
  }
  if (!ts.isCallExpression(call) || !ts.isPropertyAccessExpression(call.expression)) {
    return undefined;
  }
  const callee = call.expression.name.text;
  if (!LOOKUPS.has(callee) || (callee === "find") !== (column === "id" && outer.parent === call)) {
    return undefined;
  }
  const [construct] = checker
    .getTypeAtLocation(call.expression.expression)
    .getConstructSignatures();
  const property = construct?.getReturnType().getProperty(column);
  if (property === undefined) return undefined;
  const type = checker.getNonNullableType(checker.getTypeOfSymbol(property));
  if (type.flags & ts.TypeFlags.NumberLike) {
    return column === "id" || /(?:_id|Id)$/.test(column) ? "integer" : "number";
  }
  if (type.flags & ts.TypeFlags.BooleanLike) return "boolean";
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

function createHost(options: ts.CompilerOptions): ts.CompilerHost {
  const host = ts.createCompilerHost(options, true);
  const fileExists = host.fileExists.bind(host);
  const readFile = host.readFile.bind(host);
  host.fileExists = (name) => name === TEMPORAL_FILE || fileExists(name);
  host.readFile = (name) => (name === TEMPORAL_FILE ? TEMPORAL_LIB : readFile(name));
  return host;
}

function generateSchemas(
  program: ts.Program,
  sources: readonly { file: ts.SourceFile; text: string }[],
  plugins: readonly TscPlugin[],
): Record<string, Schema> {
  const options = program.getCompilerOptions();
  const host = createHost(options);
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
  if (application && !application.isInitialized()) await initializeForBuild(application);
  if (application?.isInitialized()) {
    await application.reloadRoutesUnlessLoaded();
  } else if (application) {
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
    rootNames: [...parsed.fileNames, TEMPORAL_FILE],
    options: parsed.options,
    plugins,
    host: createHost(parsed.options),
  });
  const templates = await jbuilderTemplates(path.join(cwd, "app/views"));
  const result = openapiDocument(program, routes, undefined, plugins, templates, cwd);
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

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export async function jbuilderTemplates(viewsDir: string, prefix = ""): Promise<Set<string>> {
  const fs = getFs();
  const templates = new Set<string>();
  const dir = getPath().join(viewsDir, prefix);
  if (!(await fs.exists(dir))) return templates;
  for (const name of await fs.readdir!(dir)) {
    const rel = prefix === "" ? name : `${prefix}/${name}`;
    if (name.endsWith(".json.jbuilder")) templates.add(rel);
    else if ((await fs.stat!(getPath().join(dir, name))).isDirectory()) {
      for (const nested of await jbuilderTemplates(viewsDir, rel)) templates.add(nested);
    }
  }
  return templates;
}
