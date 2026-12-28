import { ArgumentError } from "@blazetrails/activemodel";
import type { ModelName } from "@blazetrails/activemodel";
import { camelize } from "@blazetrails/activesupport";
import { block as rbBlock, fetch, hashDelete } from "@blazetrails/ruby-compat/hash";
import { rbFSend, rbModName, rbObjAsString, rbObjClass } from "@blazetrails/ruby-compat/object";

import { Routing } from "../../namespaces.js";
import * as PolymorphicRoutes from "./polymorphic-routes.js";
import type { RoutesProxy } from "./routes-proxy.js";

export interface ToModel {
  toModel(): PolymorphicModel;
}

export interface PolymorphicModel {
  modelName: ModelName;
  isPersisted(): boolean;
}

export interface ModelClass {
  modelName: ModelName;
}

export interface PolymorphicMappingEntry {
  call(host: PolymorphicHost, args: unknown[], onlyPath: boolean): string;
}

export interface PolymorphicRoutesAccessor {
  polymorphicMappings?: Map<string, PolymorphicMappingEntry>;
}

export interface PolymorphicHost {
  /** @internal */
  _routes: PolymorphicRoutesAccessor | null;
  fullUrlFor?(options: unknown): string;
}

export type PolymorphicArg =
  | ToModel
  | ModelClass
  | string
  | ReadonlyArray<ToModel | ModelClass | string | RoutesProxy | object | null | undefined>
  | Record<string, unknown>
  | object;

export interface PolymorphicOptions {
  action?: "edit" | "new" | (string & {});
  routingType?: "path" | "url";
  [key: string]: unknown;
}

/** @internal */
export function isModelClass(x: unknown): x is ModelClass {
  return typeof x === "function" && "modelName" in (x as object);
}

function isToModel(x: unknown): x is ToModel {
  return typeof x === "object" && x !== null && typeof (x as ToModel).toModel === "function";
}

function isHash(x: unknown): boolean {
  if (x == null) return false;
  if (typeof x !== "object") return false;
  if (Array.isArray(x)) return false;
  if (isToModel(x)) return false;
  const proto = Object.getPrototypeOf(x);
  return proto === Object.prototype || proto === null;
}

export function polymorphicUrl(
  this: PolymorphicHost,
  recordOrHashOrArray: PolymorphicArg,
  options: PolymorphicOptions = {},
): string {
  if (isHash(recordOrHashOrArray)) {
    const merged = { ...(recordOrHashOrArray as Record<string, unknown>), ...options };
    const record = merged["id"] as PolymorphicArg;
    delete merged["id"];
    return polymorphicUrl.call(this, record, merged);
  }

  const mapping = polymorphicMapping(this, recordOrHashOrArray);
  if (mapping) return mapping.call(this, [recordOrHashOrArray, options], false);

  const opts = { ...options };
  const action = hashDelete(opts, "action") as string | null;
  const type: "path" | "url" = opts.routingType ?? "url";
  delete opts.routingType;

  return HelperMethodBuilder.polymorphicMethod(this, recordOrHashOrArray, action, type, opts);
}

export function polymorphicPath(
  this: PolymorphicHost,
  recordOrHashOrArray: PolymorphicArg,
  options: PolymorphicOptions = {},
): string {
  if (isHash(recordOrHashOrArray)) {
    const merged = { ...(recordOrHashOrArray as Record<string, unknown>), ...options };
    const record = merged["id"] as PolymorphicArg;
    delete merged["id"];
    return polymorphicPath.call(this, record, merged);
  }

  const mapping = polymorphicMapping(this, recordOrHashOrArray);
  if (mapping) return mapping.call(this, [recordOrHashOrArray, options], true);

  const opts = { ...options };
  const action = hashDelete(opts, "action") as string | null;
  const type = "path";

  return HelperMethodBuilder.polymorphicMethod(this, recordOrHashOrArray, action, type, opts);
}

export function editPolymorphicUrl(
  this: PolymorphicHost,
  recordOrHash: PolymorphicArg,
  options: PolymorphicOptions = {},
): string {
  return polymorphicUrlForAction.call(this, "edit", recordOrHash, options);
}

export function editPolymorphicPath(
  this: PolymorphicHost,
  recordOrHash: PolymorphicArg,
  options: PolymorphicOptions = {},
): string {
  return polymorphicPathForAction.call(this, "edit", recordOrHash, options);
}

export function newPolymorphicUrl(
  this: PolymorphicHost,
  recordOrHash: PolymorphicArg,
  options: PolymorphicOptions = {},
): string {
  return polymorphicUrlForAction.call(this, "new", recordOrHash, options);
}

export function newPolymorphicPath(
  this: PolymorphicHost,
  recordOrHash: PolymorphicArg,
  options: PolymorphicOptions = {},
): string {
  return polymorphicPathForAction.call(this, "new", recordOrHash, options);
}

/** @internal */
export function polymorphicUrlForAction(
  this: PolymorphicHost,
  action: string,
  recordOrHash: PolymorphicArg,
  options: PolymorphicOptions,
): string {
  return polymorphicUrl.call(this, recordOrHash, { ...options, action });
}

/** @internal */
export function polymorphicPathForAction(
  this: PolymorphicHost,
  action: string,
  recordOrHash: PolymorphicArg,
  options: PolymorphicOptions,
): string {
  return polymorphicPath.call(this, recordOrHash, { ...options, action });
}

/** @internal */
export function polymorphicMapping(
  target: PolymorphicHost,
  record: unknown,
): PolymorphicMappingEntry | undefined {
  const mappings = target._routes!.polymorphicMappings;
  if (!mappings) return undefined;
  if (isToModel(record)) {
    return mappings.get(record.toModel().modelName.name);
  }
  return mappings.get(rbModName(rbObjClass(record)) ?? "");
}

type KeyStrategy = (name: ModelName) => string;

/** @internal */
export class HelperMethodBuilder {
  private static readonly CACHE: {
    path: Map<string | null, HelperMethodBuilder>;
    url: Map<string | null, HelperMethodBuilder>;
  } = { path: new Map(), url: new Map() };

  static {
    for (const action of [null, "new", "edit"] as const) {
      HelperMethodBuilder.CACHE.url.set(action, HelperMethodBuilder.build(action, "url"));
      HelperMethodBuilder.CACHE.path.set(action, HelperMethodBuilder.build(action, "path"));
    }
  }

  static get(action: string | null, type: "path" | "url"): HelperMethodBuilder {
    return fetch(
      HelperMethodBuilder.CACHE[type],
      action,
      rbBlock(() => HelperMethodBuilder.build(action, type)),
    ) as HelperMethodBuilder;
  }

  static url(): HelperMethodBuilder {
    return HelperMethodBuilder.CACHE.url.get(null)!;
  }

  static path(): HelperMethodBuilder {
    return HelperMethodBuilder.CACHE.path.get(null)!;
  }

  static build(action: string | null, type: "path" | "url"): HelperMethodBuilder {
    const prefix = action ? `${action}_` : "";
    const suffix = type;
    return action === "new"
      ? HelperMethodBuilder.singular(prefix, suffix)
      : HelperMethodBuilder.plural(prefix, suffix);
  }

  static singular(prefix: string, suffix: string): HelperMethodBuilder {
    return new HelperMethodBuilder((name) => name.singularRouteKey, prefix, suffix);
  }

  static plural(prefix: string, suffix: string): HelperMethodBuilder {
    return new HelperMethodBuilder((name) => name.routeKey, prefix, suffix);
  }

  static polymorphicMethod(
    recipient: PolymorphicHost,
    recordOrHashOrArray: PolymorphicArg,
    action: string | null,
    type: "path" | "url",
    options: Record<string, unknown>,
  ): string {
    const builder = HelperMethodBuilder.get(action, type);

    let method: string;
    let args: unknown[];
    let target: PolymorphicHost = recipient;
    if (Array.isArray(recordOrHashOrArray)) {
      recordOrHashOrArray = (recordOrHashOrArray as readonly unknown[]).filter((x) => x != null);
      if ((recordOrHashOrArray as unknown[]).length === 0) {
        throw new ArgumentError("Nil location provided. Can't build URI.");
      }
      if ((recordOrHashOrArray as unknown[])[0] instanceof Routing.RoutesProxy) {
        target = (recordOrHashOrArray as unknown[]).shift() as PolymorphicHost;
      }
      [method, args] = builder.handleList(recordOrHashOrArray as unknown[]);
    } else if (typeof recordOrHashOrArray === "string" || typeof recordOrHashOrArray === "symbol") {
      [method, args] = builder.handleString(recordOrHashOrArray);
    } else if (isModelClass(recordOrHashOrArray)) {
      [method, args] = builder.handleClass(recordOrHashOrArray);
    } else if (recordOrHashOrArray == null) {
      throw new ArgumentError("Nil location provided. Can't build URI.");
    } else {
      [method, args] = builder.handleModel(recordOrHashOrArray as ToModel);
    }

    if (Object.keys(options).length === 0) {
      return rbFSend(target, method, ...args) as string;
    } else {
      return rbFSend(target, method, ...args, options) as string;
    }
  }

  readonly suffix: string;
  readonly prefix: string;
  private readonly keyStrategy: KeyStrategy;

  constructor(keyStrategy: KeyStrategy, prefix: string, suffix: string) {
    this.keyStrategy = keyStrategy;
    this.prefix = prefix;
    this.suffix = suffix;
  }

  handleString(record: string | symbol): [string, unknown[]] {
    return [this.getMethodForString(record), []];
  }

  handleStringCall(target: PolymorphicHost, str: string | symbol): string {
    return rbFSend(target, this.getMethodForString(str)) as string;
  }

  handleClass(klass: ModelClass): [string, unknown[]] {
    return [this.getMethodForClass(klass), []];
  }

  handleClassCall(target: PolymorphicHost, klass: ModelClass): string {
    return rbFSend(target, this.getMethodForClass(klass)) as string;
  }

  handleModel(record: ToModel): [string, unknown[]] {
    const args: unknown[] = [];
    const model = record.toModel();
    const namedRoute = model.isPersisted()
      ? (args.push(model), this.getMethodForString(model.modelName.singularRouteKey))
      : this.getMethodForClass(model);
    return [namedRoute, args];
  }

  handleModelCall(target: PolymorphicHost, record: ToModel | object): string {
    const mapping = polymorphicMapping(target, record);
    if (mapping) return mapping.call(target, [record], this.suffix === "path");
    const [method, args] = this.handleModel(record as ToModel);
    return rbFSend(target, method, ...args) as string;
  }

  handleList(list: ReadonlyArray<unknown>): [string, unknown[]] {
    const recordList = [...list];
    const record = recordList.pop();
    const args: unknown[] = [];

    const route: string[] = recordList.map((parent) => {
      if (typeof parent === "symbol") return parent.description!;
      if (typeof parent === "string") {
        throw new ArgumentError("Please use symbols for polymorphic route arguments.");
      }
      if (isModelClass(parent)) {
        args.push(parent);
        return parent.modelName.singularRouteKey;
      }
      const model = (parent as ToModel).toModel();
      args.push(model);
      return model.modelName.singularRouteKey;
    });

    let tail: string;
    if (typeof record === "symbol") {
      tail = record.description!;
    } else if (typeof record === "string") {
      throw new ArgumentError("Please use symbols for polymorphic route arguments.");
    } else if (isModelClass(record)) {
      tail = this.keyStrategy(record.modelName);
    } else {
      const model = (record as ToModel).toModel();
      if (model.isPersisted()) {
        args.push(model);
        tail = model.modelName.singularRouteKey;
      } else {
        tail = this.keyStrategy(model.modelName);
      }
    }
    route.push(tail);
    route.push(this.suffix);

    const namedRoute = camelize(this.prefix + route.join("_"), "lower");
    return [namedRoute, args];
  }

  private getMethodForClass(klass: ModelClass): string {
    const name = this.keyStrategy(klass.modelName);
    return this.getMethodForString(name);
  }

  private getMethodForString(str: string | symbol): string {
    return camelize(`${this.prefix}${rbObjAsString(str)}_${this.suffix}`, "lower");
  }
}

Routing.PolymorphicRoutes = PolymorphicRoutes;
