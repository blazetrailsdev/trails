import { Configurable, include, underscore } from "@blazetrails/activesupport";
import { Correctable, SpellChecker } from "@blazetrails/did-you-mean";
import { publicInstanceMethods } from "@blazetrails/ruby-compat/include";
import { sprintf } from "@blazetrails/ruby-compat/kernel-format";
import { rbFSend, rbModName, rbObjId } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

function ownPublicMethodNames(proto: object | null | undefined): string[] {
  if (!proto) return [];
  const out: string[] = [];
  for (const name of Object.getOwnPropertyNames(proto)) {
    if (name === "constructor" || name.startsWith("_")) continue;
    const d = Object.getOwnPropertyDescriptor(proto, name);
    if (d && typeof d.value === "function") out.push(name);
  }
  return out;
}

function allPublicMethodNames(proto: object | null | undefined): string[] {
  const out = new Set<string>();
  const seen = new Set<string>();
  let cur: object | null = proto ?? null;
  while (cur && cur !== Object.prototype) {
    const own = new Set(ownPublicMethodNames(cur));
    for (const name of Object.getOwnPropertyNames(cur)) {
      if (seen.has(name)) continue;
      seen.add(name);
      if (own.has(name)) out.add(name);
    }
    cur = Object.getPrototypeOf(cur);
  }
  return [...out];
}

export type {
  ActionCallback,
  AroundCallback,
  CallbackOptions,
  CallbackPredicateLike,
} from "./callbacks.js";

export class ActionNotFound extends StandardError {
  readonly controller: Base | null;
  readonly action: string | null;

  constructor(
    message: string | null = null,
    controller: Base | null = null,
    action: string | null = null,
  ) {
    super(message ?? "AbstractController::ActionNotFound");
    this.controller = controller;
    this.action = action;
  }

  #cachedCorrections?: string[];

  get corrections(): string[] {
    if (this.#cachedCorrections !== undefined) return this.#cachedCorrections;
    this.#cachedCorrections = new SpellChecker({
      dictionary: (this.controller!.constructor as typeof Base).actionMethods(),
    }).correct(this.action!);
    return this.#cachedCorrections;
  }
}
include(ActionNotFound, Correctable);

export class Base {
  /** @internal */
  _actionName: string = "";

  get actionName(): string {
    return this._actionName;
  }
  set actionName(value: string) {
    this._actionName = value;
  }

  protected _responseBody: unknown = null;

  get responseBody(): unknown {
    return this._responseBody;
  }
  setResponseBody(responseBody: unknown): unknown {
    this._responseBody = responseBody;
    return undefined;
  }

  protected _formats: unknown = null;

  get formats(): unknown {
    return this._formats;
  }
  set formats(value: unknown) {
    this._formats = value;
  }

  private static readonly _internalMethods: ReadonlySet<string> = new Set([
    "constructor",
    "processAction",
    "sendAction",
    "isActionMethod",
    "methodForAction",
    "actionMissing",
    "dispatch",
    "head",
    "setHeader",
    "getHeader",
    "toA",
    "render",
    "renderToString",
    "redirectTo",
    "redirectBack",
    "respondTo",
    "freshWhen",
    "stale",
    "expiresIn",
    "expiresNow",
    "sendFile",
    "sendData",
    "verifyAuthenticityToken",
    "formAuthenticityToken",
    "inspect",
    "controllerPath",
    "controllerName",
    "isContentSecurityPolicy",
    "contentSecurityPolicyNonce",
    "currentContentSecurityPolicy",
    "rateLimiting",
  ]);

  private static _actionMethodCache?: ReadonlySet<string>;

  protected static _abstract: boolean = false;

  /** @internal */
  static get abstract(): boolean {
    return Object.hasOwn(this, "_abstract") ? this._abstract : false;
  }

  /** @internal */
  static isAbstract(): boolean {
    return this.abstract;
  }

  /** @internal */
  static abstractBang(): void {
    this._abstract = true;
  }

  static {
    this.abstractBang();
  }

  /** @internal */
  protected static _controllerPath?: string;

  static controllerPath(): string {
    if (Object.hasOwn(this, "_controllerPath")) {
      return this._controllerPath!;
    }
    const name = rbModName(this);
    if (!name) return (this._controllerPath = "");
    const SUFFIX = "Controller";
    const stripped = name.endsWith(SUFFIX) ? name.slice(0, -SUFFIX.length) : name;
    return (this._controllerPath = underscore(stripped));
  }

  /** @internal */
  static internalMethods(): string[] {
    const collected = new Set<string>();
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    let cursor: typeof Base = this;
    while (cursor && !cursor.isAbstract()) {
      for (const name of ownPublicMethodNames(cursor.prototype)) collected.add(name);
      const next = Object.getPrototypeOf(cursor);
      if (!next || next === Function.prototype) break;
      cursor = next as typeof Base;
    }
    const abstractProto = cursor?.prototype ?? Base.prototype;
    const all = new Set<string>(allPublicMethodNames(abstractProto));
    for (const name of collected) all.delete(name);
    for (const name of Base._internalMethods) all.add(name);
    return [...all];
  }

  /** @internal */
  static clearActionMethodsBang(): void {
    this._actionMethodCache = undefined;
  }

  /** @internal */
  static methodAdded(_name: string): void {
    this.clearActionMethodsBang();
  }

  /** @internal */
  static eagerLoadBang(): void {
    this.actionMethods();
  }

  static actionMethods(): ReadonlySet<string> {
    if (!Object.hasOwn(this, "_actionMethodCache") || !this._actionMethodCache) {
      const internalMethods = new Set(this.internalMethods());
      const publicMethods = new Set(publicInstanceMethods(this, true));
      const methods = allPublicMethodNames(this.prototype).filter(
        (name) => publicMethods.has(name) && !internalMethods.has(name),
      );
      this._actionMethodCache = new Set(methods);
    }
    return this._actionMethodCache;
  }

  /** @internal */
  async processAction(action: string, ...args: unknown[]): Promise<unknown> {
    return this.sendAction(action, ...args);
  }

  /** @internal */
  sendAction(method: string, ...args: unknown[]): unknown {
    return rbFSend(this, method, ...args);
  }

  async process(action: string, ...args: unknown[]): Promise<unknown> {
    this._actionName = String(action);

    const actionName = this._findActionName(this._actionName);
    if (!actionName) {
      throw new ActionNotFound(
        `The action '${action}' could not be found for ${this.constructor.name}`,
        this,
        action,
      );
    }

    this._responseBody = null;

    return this.processAction(actionName, ...args);
  }

  controllerPath(): string {
    return (this.constructor as typeof Base).controllerPath();
  }

  actionMethods(): ReadonlySet<string> {
    return (this.constructor as typeof Base).actionMethods();
  }

  isAvailableAction(actionName: string): boolean {
    return this._findActionName(actionName) !== undefined;
  }

  inspect(): string {
    return `#<${this.constructor.name}:${sprintf("%#016x", rbObjId(this) << 1)}>`;
  }

  /** @internal */
  isActionMethod(name: string): boolean {
    return (this.constructor as typeof Base).actionMethods().has(name);
  }

  /** @internal */
  _handleActionMissing(...args: unknown[]): unknown {
    return (this as any).actionMissing?.(this.actionName, ...args);
  }

  /** @internal */
  _findActionName(actionName: string): string | undefined {
    return this._validActionName(actionName) ? this.methodForAction(actionName) : undefined;
  }

  /** @internal */
  methodForAction(actionName: string): string | undefined {
    if (this.isActionMethod(actionName)) return actionName;
    if (typeof (this as any).actionMissing === "function") return "_handleActionMissing";
    return undefined;
  }

  /** @internal */
  _validActionName(actionName: string): boolean {
    return !actionName.includes("/");
  }

  static supportsPath(): boolean {
    return true;
  }

  get performed(): boolean {
    return this.responseBody != null;
  }
}

include(Base, Configurable);
