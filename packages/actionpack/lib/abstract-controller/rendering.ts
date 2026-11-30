import { ViewPaths } from "@blazetrails/actionview";
import { Concern, extend, include, isPlainObject } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { Module } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Mime } from "../action-dispatch/http/mime-type.js";
import { Error } from "./error.js";

const DEFAULT_DOUBLE_RENDER_MESSAGE =
  "Render and/or redirect were called multiple times in this action. " +
  "Please note that you may only call render OR redirect, and at most " +
  "once per action. Also note that neither redirect nor render terminate " +
  "execution of the action, so if you want to exit an action after " +
  'redirecting, you need to do something like "redirect_to(...); return".';

export class DoubleRenderError extends Error {
  constructor(message?: string) {
    super(message ?? DEFAULT_DOUBLE_RENDER_MESSAGE);
    this.name = "DoubleRenderError";
  }
}

export const DEFAULT_PROTECTED_INSTANCE_VARIABLES: readonly string[] = [
  "_actionName",
  "_responseBody",
  "_formats",
  "_prefixes",
];

export interface RenderOptions {
  html?: unknown;
  [key: string]: unknown;
}

export interface RenderingHost {
  readonly responseBody: unknown;
  setResponseBody(responseBody: unknown): void | Promise<void>;
  renderToBody(options: RenderOptions): unknown;
  /** @internal */
  _setHtmlContentType(): void;
  /** @internal */
  _setRenderedContentType(format: unknown): void;
  /** @internal */
  _setVaryHeader(): void;
  renderedFormat(): unknown;
  /** @internal */
  _normalizeRender(...args: unknown[]): RenderOptions;
  /** @internal */
  _normalizeArgs(...args: unknown[]): RenderOptions;
  /** @internal */
  _processVariant(options: RenderOptions): void;
  /** @internal */
  _normalizeOptions(options: RenderOptions): RenderOptions;
}

export function render<T extends RenderingHost>(this: T, ...args: unknown[]): unknown {
  const options = this._normalizeRender(...args);
  const renderedBody = this.renderToBody(options);
  const set = async (renderedBody: unknown): Promise<unknown> => {
    if (options.html != null && options.html !== false) {
      this._setHtmlContentType();
    } else {
      this._setRenderedContentType(this.renderedFormat());
    }
    this._setVaryHeader();
    await this.setResponseBody(renderedBody);
    return renderedBody;
  };
  if (typeof (renderedBody as PromiseLike<unknown> | null)?.then === "function") {
    return Promise.resolve(renderedBody).then(set);
  }
  return set(renderedBody);
}

export function renderToString<T extends RenderingHost>(this: T, ...args: unknown[]): unknown {
  const options = this._normalizeRender(...args);
  return this.renderToBody(options);
}

export function renderToBody(options: RenderOptions = {}): void {}

export function renderedFormat(): unknown {
  return Mime.get("text");
}

export function viewAssigns<T extends object>(this: T): Record<string, unknown> {
  const protectedIvars = (this as { _protectedIvars(): readonly string[] })._protectedIvars();
  const variables = Object.keys(this).filter((name) => !protectedIvars.includes(name));
  const out: Record<string, unknown> = Object.create(null);
  for (const name of variables) out[name] = (this as Record<string, unknown>)[name];
  return out;
}

/** @internal */
export function _normalizeArgs(action?: unknown, options: RenderOptions = {}): RenderOptions {
  if (rbObjRespondTo(action, "isPermitted")) {
    if ((action as { isPermitted(): boolean }).isPermitted()) {
      return action as RenderOptions;
    }
    throw new ArgumentError("render parameters are not permitted");
  }
  if (isPlainObject(action) || action instanceof Hash) {
    return action as RenderOptions;
  }
  return options;
}

/** @internal */
export function _normalizeOptions(options: RenderOptions): RenderOptions {
  return options;
}

/** @internal */
export function _processOptions(options: RenderOptions): RenderOptions {
  return options;
}

/** @internal */
export function _normalizeRender(
  this: Pick<RenderingHost, "_normalizeArgs" | "_processVariant" | "_normalizeOptions">,
  ...args: unknown[]
): RenderOptions {
  const options = this._normalizeArgs(...args);
  this._processVariant(options);
  this._normalizeOptions(options);
  return options;
}

/** @internal */
export function _processVariant(_options: RenderOptions): void {}

/** @internal */
export function _processFormat(_format: unknown): void {}

/** @internal */
export function _setHtmlContentType(): void {}

/** @internal */
export function _setVaryHeader(): void {}

/** @internal */
export function _setRenderedContentType(_format: unknown): void {}

/** @internal */
export function _protectedIvars(): readonly string[] {
  return DEFAULT_PROTECTED_INSTANCE_VARIABLES;
}

export const Rendering = new Module((mod) => {
  extend(mod, Concern);
  include(mod, ViewPaths);

  mod.defineMethod("render", render);
  mod.defineMethod("renderToString", renderToString);
  mod.defineMethod("renderToBody", renderToBody);
  mod.defineMethod("renderedFormat", renderedFormat);
  mod.defineMethod("viewAssigns", viewAssigns);
  mod.defineMethod("_normalizeArgs", _normalizeArgs);
  mod.defineMethod("_normalizeOptions", _normalizeOptions);
  mod.defineMethod("_processOptions", _processOptions);
  mod.defineMethod("_processFormat", _processFormat);
  mod.defineMethod("_processVariant", _processVariant);
  mod.defineMethod("_setHtmlContentType", _setHtmlContentType);
  mod.defineMethod("_setVaryHeader", _setVaryHeader);
  mod.defineMethod("_setRenderedContentType", _setRenderedContentType);
  mod.defineMethod("_normalizeRender", _normalizeRender);
  mod.defineMethod("_protectedIvars", _protectedIvars);
});
