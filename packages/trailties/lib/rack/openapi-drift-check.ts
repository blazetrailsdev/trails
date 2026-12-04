import { hashAref } from "@blazetrails/ruby-compat/hash";
import type { Logger } from "@blazetrails/activesupport";
import type { RackApp, RackEnv, RackResponse } from "@blazetrails/rack";
import { rbCheckArrayType } from "@blazetrails/ruby-compat/array";
import { File } from "@blazetrails/ruby-compat/file";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

type Schema = Record<string, unknown>;
type Operation = {
  parameters?: { name: string; in: string }[];
  requestBody?: { content?: Record<string, { schema?: Schema }> };
  responses?: Record<string, { content?: Record<string, { schema?: Schema }> }>;
};
type Document = {
  paths?: Record<string, Record<string, Operation>>;
  components?: { schemas?: Record<string, Schema> };
};

/** @noRailsEquivalent PERMANENT */
export class OpenapiDriftCheck {
  private app: RackApp | { call: RackApp };
  private path: string;
  private logger: Logger;
  private action: "log" | "raise";

  constructor(
    app: RackApp | { call: RackApp },
    path: string,
    logger: Logger,
    action: "log" | "raise" = "log",
  ) {
    this.app = app;
    this.path = path;
    this.logger = logger;
    this.action = action;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const document = (await File.isExistAsync(this.path))
      ? (JSON.parse(await File.readAsync(this.path)) as Document)
      : undefined;
    if (document !== undefined) await this.checkRequest(document, env);
    const response = await (rbProcCall(this.app, env) as Promise<RackResponse>);
    const [status, headers] = response;
    const contentType = String(hashAref(headers, "content-type") ?? "");
    if (!/^application\/(?:[\w.+-]+\+)?json\b/.test(contentType)) return response;
    const body = rbCheckArrayType(response[2]) as Array<string | Uint8Array> | null;
    if (body == null) return response;
    response[2] = body;
    if (document === undefined) return response;

    const route = `${String(env.REQUEST_METHOD)} ${String(env.PATH_INFO)}`;
    const schema = responseSchema(document, env, status);
    if (schema === undefined) return response;

    const decoder = new TextDecoder();
    const text = body
      .map((part) => (typeof part === "string" ? part : decoder.decode(part)))
      .join("");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      this.drift(`OpenAPI drift: ${route} ${status}: body is not JSON`);
      return response;
    }
    const pointer = firstDifference(document, schema, json, "");
    if (pointer != null) {
      this.drift(`OpenAPI drift: ${route} ${status} at ${pointer === "" ? "/" : pointer}`);
    }
    return response;
  }

  private async checkRequest(document: Document, env: RackEnv): Promise<void> {
    const found = operation(document, env);
    if (found === undefined) return;
    const route = `${String(env.REQUEST_METHOD)} ${String(env.PATH_INFO)}`;
    const declared = new Set(
      (found.parameters ?? []).map((parameter) => `${parameter.in} ${parameter.name}`),
    );
    for (const key of queryKeys(String(env.QUERY_STRING ?? ""))) {
      if (!FRAMEWORK_KEYS.has(key) && !declared.has(`query ${key}`)) {
        this.drift(`OpenAPI drift: ${route} request query ${key}`);
      }
    }
    if (!/^application\/(?:[\w.+-]+\+)?json\b/.test(String(env.CONTENT_TYPE ?? ""))) return;
    const input = env["rack.input"] as { read(): unknown; rewind?(): unknown } | undefined;
    if (input?.rewind === undefined) return;
    const text = await input.read();
    await input.rewind();
    let json: unknown;
    try {
      json = JSON.parse(
        typeof text === "string" ? text : new TextDecoder().decode(text as Uint8Array),
      );
    } catch {
      return;
    }
    if (json === null || typeof json !== "object" || Array.isArray(json)) return;
    const schema = found.requestBody?.content?.["application/json"]?.schema;
    const keys = schema === undefined ? new Set<string>() : bodyKeys(document, schema);
    for (const key of Object.keys(json)) {
      if (FRAMEWORK_KEYS.has(key) || declared.has(`path ${key}`) || keys?.has(key) !== false)
        continue;
      this.drift(`OpenAPI drift: ${route} request body ${key}`);
    }
  }

  private drift(message: string): void {
    if (this.action === "raise") throw new RuntimeError(message);
    this.logger.warn(message);
  }
}

const FRAMEWORK_KEYS = new Set(["controller", "action", "format", "authenticity_token", "_method"]);

function queryKeys(query: string): string[] {
  return query
    .split(/[&;]/)
    .filter((pair) => pair !== "")
    .map((pair) => {
      const name = pair.split("=")[0].replace(/\+/g, " ");
      try {
        return decodeURIComponent(name).split("[")[0];
      } catch {
        return name.split("[")[0];
      }
    });
}

function bodyKeys(document: Document, schema: Schema, depth = 0): Set<string> | null {
  if (depth > 8) return null;
  if (typeof schema.$ref === "string") {
    const target = document.components?.schemas?.[schema.$ref.replace("#/components/schemas/", "")];
    return target === undefined ? null : bodyKeys(document, target, depth + 1);
  }
  const keys = new Set(Object.keys(schema.properties ?? {}));
  if (schema.additionalProperties === true || typeof schema.additionalProperties === "object") {
    return null;
  }
  for (const keyword of ["oneOf", "anyOf", "allOf"] as const) {
    for (const branch of (schema[keyword] ?? []) as Schema[]) {
      const inner = bodyKeys(document, branch, depth + 1);
      if (inner === null) return null;
      for (const key of inner) keys.add(key);
    }
  }
  return keys;
}

function operation(document: Document, env: RackEnv): Operation | undefined {
  const method = String(env.REQUEST_METHOD).toLowerCase();
  const path = String(env.PATH_INFO).replace(/\.json$/, "");
  for (const [template, operations] of Object.entries(document.paths ?? {})) {
    const source = template
      .split(/\{\w+\}/)
      .map((segment) => segment.replace(/[.*+?^$()|[\]\\]/g, "\\$&"))
      .join("[^/]+");
    if (!new RegExp(`^${source}/?$`).test(path)) continue;
    return operations[method];
  }
  return undefined;
}

function responseSchema(document: Document, env: RackEnv, status: number): Schema | undefined {
  const responses = operation(document, env)?.responses;
  const entry = responses?.[String(status)] ?? responses?.default;
  return entry?.content?.["application/json"]?.schema;
}

function firstDifference(
  document: Document,
  schema: Schema,
  value: unknown,
  pointer: string,
): string | null {
  if (typeof schema.$ref === "string") {
    const name = schema.$ref.replace("#/components/schemas/", "");
    const target = document.components?.schemas?.[name];
    const miss = target === undefined ? null : firstDifference(document, target, value, pointer);
    if (miss != null) return miss;
  }
  for (const keyword of ["oneOf", "anyOf"] as const) {
    const branches = schema[keyword] as Schema[] | undefined;
    if (branches === undefined) continue;
    const misses = branches.map((branch) => firstDifference(document, branch, value, pointer));
    const matches = misses.filter((miss) => miss == null).length;
    if (keyword === "oneOf" ? matches === 1 : matches > 0) continue;
    if (matches > 1) return pointer;
    return misses.sort((a, b) => b!.length - a!.length)[0] ?? null;
  }
  if ("const" in schema && schema.const !== value) return pointer;
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return pointer;
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((type) => isType(type as string, value))) return pointer;
  }
  if (Array.isArray(value)) {
    if (schema.items === undefined) return null;
    for (const [index, item] of value.entries()) {
      const miss = firstDifference(document, schema.items as Schema, item, `${pointer}/${index}`);
      if (miss != null) return miss;
    }
    return null;
  }
  if (value === null || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const properties = (schema.properties ?? {}) as Record<string, Schema>;
  for (const key of (schema.required ?? []) as string[]) {
    if (!Object.hasOwn(record, key)) return `${pointer}/${escape(key)}`;
  }
  for (const [key, item] of Object.entries(record)) {
    const child = `${pointer}/${escape(key)}`;
    if (Object.hasOwn(properties, key)) {
      const miss = firstDifference(document, properties[key], item, child);
      if (miss != null) return miss;
    } else if (schema.additionalProperties === false) {
      return child;
    } else if (typeof schema.additionalProperties === "object") {
      const miss = firstDifference(document, schema.additionalProperties as Schema, item, child);
      if (miss != null) return miss;
    }
  }
  return null;
}

function isType(type: string, value: unknown): boolean {
  switch (type) {
    case "null":
      return value === null;
    case "array":
      return Array.isArray(value);
    case "object":
      return value !== null && typeof value === "object" && !Array.isArray(value);
    case "integer":
      return Number.isInteger(value);
    default:
      return typeof value === type;
  }
}

function escape(key: string): string {
  return key.replace(/~/g, "~0").replace(/\//g, "~1");
}
