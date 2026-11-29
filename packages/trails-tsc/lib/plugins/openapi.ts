import ts from "typescript-6";
import {
  SchemaGenerator,
  createFormatter,
  createParser,
  DEFAULT_CONFIG,
  type CompletedConfig,
  type Schema,
} from "ts-json-schema-generator";
import { camelize } from "@blazetrails/activesupport";
import { getFs, getPath, rbFLoad, TopLevel } from "@blazetrails/ruby-compat";

export interface OpenapiRoute {
  verb: string;
  path: string;
  reqs: string;
}

export interface OpenapiResult {
  document: Record<string, unknown>;
  warnings: string[];
}

interface Render {
  status: string;
  type: ts.Type;
  node: ts.Node;
}

const VIRTUAL = "__trails_openapi__.ts";
const IMPORT_TYPE = /import\("([^"]+?)(?:\.[cm]?[jt]s)?"(?:, \{[^)]*\})?\)/g;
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
  const pending: { op: Record<string, unknown>; status: string; alias: string }[] = [];
  const aliases: string[] = [];
  const paths: Record<string, Record<string, unknown>> = {};

  for (const route of routes) {
    const [endpoint] = route.reqs.split(" ");
    const hash = endpoint.indexOf("#");
    if (hash === -1) continue;
    const controller = endpoint.slice(0, hash);
    const action = endpoint.slice(hash + 1);
    const method = findAction(program, controller, action);
    const renders = method ? findRenders(checker, method) : [];
    const responses: Record<string, unknown> = {};
    const op: Record<string, unknown> = { operationId: `${controller}#${action}`, responses };
    const parameters = pathParameters(route.path);
    if (parameters.length > 0) op.parameters = parameters;
    for (const render of renders) {
      const text = checker.typeToString(
        render.type,
        undefined,
        ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseFullyQualifiedType,
      );
      if (UNTYPED.has(text) || render.type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) {
        warnings.push(
          `${camelize(controller)}Controller#${camelize(action, false)}: json body is untyped (${text})`,
        );
        responses[render.status] = {
          description: render.status,
          content: { "application/json": {} },
        };
        continue;
      }
      const alias = `T${aliases.length}`;
      aliases.push(`export type ${alias} = ${text.replace(IMPORT_TYPE, 'import("$1.js")')};`);
      pending.push({ op, status: render.status, alias });
    }
    if (Object.keys(responses).length === 0 && renders.length === 0) {
      responses.default = { description: "default" };
    }
    for (const verb of route.verb.split("|")) {
      if (verb === "") continue;
      (paths[openapiPath(route.path)] ??= {})[verb.toLowerCase()] = op;
    }
  }

  if (pending.length > 0) {
    const schemas = generateSchemas(program, aliases.join("\n"));
    for (const { op, status, alias } of pending) {
      (op.responses as Record<string, unknown>)[status] = {
        description: status,
        content: { "application/json": { schema: schemas[alias] } },
      };
    }
  }

  return { document: { openapi: "3.1.0", info, paths }, warnings };
}

function findAction(
  program: ts.Program,
  controller: string,
  action: string,
): ts.MethodDeclaration | undefined {
  const className = `${camelize(controller.split("/").at(-1)!)}Controller`;
  const methodName = camelize(action, false);
  for (const sourceFile of program.getSourceFiles()) {
    if (sourceFile.isDeclarationFile) continue;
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

function findRenders(checker: ts.TypeChecker, method: ts.MethodDeclaration): Render[] {
  const renders = new Map<string, Render>();
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "render" &&
      node.arguments.length > 0 &&
      ts.isObjectLiteralExpression(node.arguments[0])
    ) {
      let json: ts.Expression | undefined;
      let status = "200";
      for (const prop of node.arguments[0].properties) {
        if (!ts.isPropertyAssignment(prop) || !ts.isIdentifier(prop.name)) continue;
        if (prop.name.text === "json") json = prop.initializer;
        if (prop.name.text === "status") status = statusCode(prop.initializer);
      }
      if (json && !renders.has(status)) {
        renders.set(status, { status, type: checker.getTypeAtLocation(json), node: json });
      }
    }
    ts.forEachChild(node, visit);
  };
  if (method.body) visit(method.body);
  return [...renders.values()];
}

const STATUS_NAMES: Record<string, string> = {
  ok: "200",
  created: "201",
  accepted: "202",
  noContent: "204",
  badRequest: "400",
  unauthorized: "401",
  forbidden: "403",
  notFound: "404",
  conflict: "409",
  unprocessableEntity: "422",
  unprocessableContent: "422",
  internalServerError: "500",
};

function statusCode(node: ts.Expression): string {
  if (ts.isNumericLiteral(node)) return node.text;
  if (ts.isStringLiteralLike(node)) {
    const name = camelize(node.text.replace(/^:/, ""), false);
    return STATUS_NAMES[name] ?? node.text;
  }
  return "default";
}

function openapiPath(path: string): string {
  return path.replace(/\(\.:format\)$/, "").replace(/[:*](\w+)/g, "{$1}");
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
  for (const statement of typed.getSourceFile(fileName)!.statements) {
    if (!ts.isTypeAliasDeclaration(statement)) continue;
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
  opts: { cwd: string; project?: string; output?: string } = { cwd: "." },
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
  await fs.mkdir!(path.dirname(output), { recursive: true });
  await fs.writeFile!(output, JSON.stringify(result.document, null, 2) + "\n");
  return result;
}
