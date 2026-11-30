import ts from "typescript-5";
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
}

interface Pending {
  target: Record<string, unknown>;
  key: string;
  wrap: (schema: unknown) => unknown;
  aliases: Body[];
  where: string;
}

const PRINT = ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseFullyQualifiedType;

const VIRTUAL = "__trails_openapi__.ts";
const IMPORT_TYPE = /import\("([^"]+?)(?:\.[cm]?[jt]s)?"(?:, \{[^)]*\})?\)/g;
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
): OpenapiResult {
  const checker = program.getTypeChecker();
  const warnings: string[] = [];
  const pending: Pending[] = [];
  const sources: string[] = [];
  const paths: Record<string, Record<string, unknown>> = {};
  const components = new Map<string, { alias: string; text: string }>();
  const print = (type: ts.Type): string => checker.typeToString(type, undefined, PRINT);
  const source = (text: string): string => {
    const alias = `T${sources.length}`;
    sources.push(`export type ${alias} = ${text.replace(IMPORT_TYPE, 'import("$1.js")')};`);
    return alias;
  };
  const body = (type: ts.Type, text: string): Body => {
    const model = componentFor(checker, type);
    if (!model) return { alias: source(text), text };
    const modelText = print(model.type);
    let name = model.name;
    while (components.has(name) && components.get(name)!.text !== modelText) {
      name = `${name}_${fnv(modelText)}`;
    }
    let component = components.get(name);
    if (!component) {
      component = { alias: source(modelText), text: modelText };
      components.set(name, component);
    }
    return { alias: component.alias, text, component: name, array: model.array };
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
      : new Map<string, ts.Type[]>();
    const permitted = method ? findPermit(checker, method) : undefined;
    const responses: Record<string, unknown> = {};
    const op: Record<string, unknown> = { operationId: `${controller}#${action}`, responses };
    const parameters = pathParameters(route.path);
    if (parameters.length > 0) op.parameters = parameters;
    if (permitted) {
      const requestBody = { required: true, content: { "application/json": {} } };
      op.requestBody = requestBody;
      pending.push({
        target: requestBody,
        key: "content",
        wrap: (schema) => ({ "application/json": { schema } }),
        aliases: [{ alias: source(permitted), text: permitted }],
        where,
      });
    }
    for (const [status, types] of renders) {
      const aliases: Pending["aliases"] = [];
      for (const type of types) {
        const text = print(type);
        if (UNTYPED.has(text) || type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) {
          warnings.push(`${where}: json body is untyped (${text})`);
          aliases.length = 0;
          break;
        }
        aliases.push(body(type, text));
      }
      responses[status] = { description: status, content: { "application/json": {} } };
      if (aliases.length > 0) {
        pending.push({
          target: responses,
          key: status,
          wrap: (schema) => ({ description: status, content: { "application/json": { schema } } }),
          aliases,
          where,
        });
      }
    }
    if (renders.size === 0) responses.default = { description: "default" };
    for (const verb of route.verb.split("|")) {
      if (verb === "") continue;
      (paths[openapiPath(route.path)] ??= {})[verb.toLowerCase()] = op;
    }
  }

  const document: Record<string, unknown> = { openapi: "3.1.0", info, paths };
  if (pending.length > 0) {
    const schemas = generateSchemas(program, sources.join("\n"));
    const used: Record<string, unknown> = {};
    for (const { target, key, wrap, aliases, where } of pending) {
      const unnamed = aliases.find(({ alias }) => schemas[alias] === undefined);
      if (unnamed) {
        warnings.push(`${where}: json body type cannot be named (${unnamed.text})`);
        continue;
      }
      const [first, ...rest] = aliases.map(({ alias, component, array }) => {
        if (component === undefined) return schemas[alias];
        used[component] = schemas[alias];
        const ref = { $ref: `#/components/schemas/${component}` };
        return array ? { type: "array", items: ref } : ref;
      });
      target[key] = wrap(rest.length === 0 ? first : { oneOf: [first, ...rest] });
    }
    if (Object.keys(used).length > 0) document.components = { schemas: used };
  }

  return { document: canonical(document) as Record<string, unknown>, warnings };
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
  const args = type.aliasTypeArguments ?? [];
  if (type.aliasSymbol && args.length > 0) {
    const model = args.find(isModel);
    if (!model) return undefined;
    const options = args
      .filter((arg) => arg !== model)
      .map((arg) => checker.typeToString(arg, undefined, PRINT))
      .join(", ");
    const name = options === "" ? model.symbol.name : `${model.symbol.name}_${fnv(options)}`;
    return { name, type, array };
  }
  return isModel(type) ? { name: type.symbol.name, type, array } : undefined;
}

function isModel(type: ts.Type): boolean {
  return (
    (type.flags & ts.TypeFlags.Object) !== 0 &&
    type.symbol !== undefined &&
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

function findPermit(checker: ts.TypeChecker, method: ts.MethodDeclaration): string | undefined {
  const klass = method.parent;
  const seen = new Set<ts.Node>();
  let found: string | undefined;
  const visit = (node: ts.Node): void => {
    if (found !== undefined) return;
    if (ts.isFunctionLike(node) && !ts.isArrowFunction(node)) return;
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const callee = node.expression;
      if (callee.name.text === "permit") {
        const shape = paramsShape(checker, checker.getTypeAtLocation(node));
        if (shape !== undefined) {
          const receiver = callee.expression;
          const key =
            ts.isCallExpression(receiver) &&
            ts.isPropertyAccessExpression(receiver.expression) &&
            receiver.expression.name.text === "require" &&
            receiver.arguments.length === 1 &&
            ts.isStringLiteralLike(receiver.arguments[0])
              ? receiver.arguments[0].text
              : undefined;
          found = key === undefined ? shape : `{ ${JSON.stringify(key)}: ${shape} }`;
          return;
        }
      }
      if (
        callee.expression.kind === ts.SyntaxKind.ThisKeyword &&
        callee.name.text.endsWith("Params") &&
        ts.isClassLike(klass)
      ) {
        for (const member of klass.members) {
          if (
            ts.isMethodDeclaration(member) &&
            member.body &&
            !seen.has(member) &&
            member.name.getText() === callee.name.text
          ) {
            seen.add(member);
            ts.forEachChild(member.body, visit);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  seen.add(method);
  if (method.body) ts.forEachChild(method.body, visit);
  return found;
}

function paramsShape(checker: ts.TypeChecker, type: ts.Type): string | undefined {
  if (checker.isArrayType(type)) {
    const element = checker.getTypeArguments(type as ts.TypeReference)[0];
    const inner = paramsShape(checker, element);
    return inner === undefined ? undefined : `(${inner})[]`;
  }
  if (type.isUnion()) {
    const arms = type.types.map((arm) => paramsShape(checker, arm));
    return arms.some((arm) => arm === undefined) ? undefined : arms.join(" | ");
  }
  if (type.symbol?.name !== "Parameters" || !(type.flags & ts.TypeFlags.Object)) return undefined;
  const [shape] = checker.getTypeArguments(type as ts.TypeReference);
  if (!shape) return undefined;
  const members = shape.getProperties().map((prop) => {
    const propType = checker.getTypeOfSymbol(prop);
    const text = paramsShape(checker, propType) ?? checker.typeToString(propType, undefined, PRINT);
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
): Map<string, ts.Type[]> {
  const renders = new Map<string, ts.Type[]>();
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
      let status = "200";
      for (const prop of node.arguments[0].properties) {
        if (!ts.isPropertyAssignment(prop) || !ts.isIdentifier(prop.name)) continue;
        if (prop.name.text === "json") json = prop.initializer;
        if (prop.name.text === "status") {
          status = statusCode(prop.initializer);
          if (status === "default") {
            warnings.push(
              `${where}: status ${prop.initializer.getText()} is not a known status code`,
            );
          }
        }
      }
      if (json) {
        const type = checker.getTypeAtLocation(json);
        const types = renders.get(status) ?? [];
        if (!types.includes(type)) types.push(type);
        renders.set(status, types);
      }
    }
    ts.forEachChild(node, visit);
  };
  if (method.body) ts.forEachChild(method.body, visit);
  return renders;
}

function statusCode(node: ts.Expression): string {
  if (ts.isNumericLiteral(node)) return node.text;
  if (!ts.isStringLiteralLike(node)) return "default";
  try {
    return String(rackStatusCode(node.text));
  } catch {
    return "default";
  }
}

function openapiPath(path: string): string {
  let required = path;
  while (OPTIONAL.test(required)) required = required.replace(OPTIONAL, "");
  return required.replace(/[:*](\w+)/g, "{$1}");
}

function pathParameters(path: string): Record<string, unknown>[] {
  return [...openapiPath(path).matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
    name,
    in: "path",
    required: true,
    schema: { type: "string" },
  }));
}

function generateSchemas(program: ts.Program, source: string): Record<string, Schema> {
  const options = program.getCompilerOptions();
  const host = ts.createCompilerHost(options, true);
  const fileName = getPath().resolve(program.getCurrentDirectory(), VIRTUAL);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, languageVersion, ...rest) =>
    name === fileName
      ? ts.createSourceFile(name, source, languageVersion, true)
      : getSourceFile(name, languageVersion, ...rest);
  const fileExists = host.fileExists.bind(host);
  host.fileExists = (name) => name === fileName || fileExists(name);
  const typed = ts.createProgram({
    rootNames: [...program.getRootFileNames(), fileName],
    options,
    host,
    oldProgram: program,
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
  const sourceFile = typed.getSourceFile(fileName)!;
  const unresolved = new Set(
    ts
      .getPreEmitDiagnostics(typed, sourceFile)
      .map((d) => sourceFile.getLineAndCharacterOfPosition(d.start ?? 0).line),
  );
  for (const statement of sourceFile.statements) {
    if (!ts.isTypeAliasDeclaration(statement)) continue;
    if (unresolved.has(sourceFile.getLineAndCharacterOfPosition(statement.getStart()).line))
      continue;
    const {
      $schema: _,
      definitions,
      ...schema
    } = JSON.parse(JSON.stringify(generator.createSchemaFromNodes([statement]))) as Schema;
    schemas[statement.name.text] =
      definitions && Object.keys(definitions).length > 0 ? { ...schema, definitions } : schema;
  }
  return schemas;
}

export async function buildOpenapi(
  opts: { cwd: string; project?: string; output?: string; check?: boolean } = { cwd: "." },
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
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options });
  const result = openapiDocument(program, routes);
  const output = path.resolve(cwd, opts.output ?? "tmp/openapi.json");
  const text = JSON.stringify(result.document, null, 2) + "\n";
  if (opts.check) {
    const committed = (await fs.exists(output)) ? await fs.readFile(output, "utf8") : undefined;
    if (committed === text) return { ...result, output, changes: [] };
    const changes =
      committed === undefined
        ? [`+ ${output}`]
        : openapiChanges(JSON.parse(committed) as Record<string, unknown>, result.document);
    return { ...result, output, changes: changes.length > 0 ? changes : ["~ formatting"] };
  }
  await fs.mkdir!(path.dirname(output), { recursive: true });
  await fs.writeFile!(output, text);
  return { ...result, output };
}
