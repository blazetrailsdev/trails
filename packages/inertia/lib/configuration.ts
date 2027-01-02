import { underscore, type CacheStore } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { hashAset, update } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import {
  rbInspect,
  rbModName,
  rbObjRespondTo,
  rtest,
  toSym,
} from "@blazetrails/ruby-compat/object";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { Trails } from "@blazetrails/trailties";
import type { Controller } from "./base-prop.js";
import type { Config as DevtoolsConfig } from "./devtools/config.js";
import type { SSRError } from "./errors.js";
import { InertiaRails } from "./namespaces.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Evaluated<T> = T | ((this: any, controller: any) => T);

export type ComponentPathResolver = (options: {
  path: string | null | undefined;
  action: string;
}) => string;

export type PropTransformer = (options: {
  props: Record<string, unknown>;
}) => Record<string, unknown> | Promise<Record<string, unknown>>;

export type TitleTemplate = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  this: any,
  title: string | null,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  controller?: any,
) => string | null | undefined;

export interface ConfigurationOptions {
  deepMergeSharedData?: Evaluated<boolean>;
  defaultRender?: Evaluated<boolean>;
  componentPathResolver?: ComponentPathResolver;
  propTransformer?: PropTransformer;
  layout?: Evaluated<string | boolean | null>;
  encryptHistory?: Evaluated<boolean>;
  preserveBigIntegers?: Evaluated<boolean>;
  liveStreamsSecret?: Evaluated<string | null>;
  ssrEnabled?: Evaluated<boolean>;
  ssrUrl?: Evaluated<string | null>;
  ssrTimeout?: Evaluated<number | string>;
  ssrRaiseOnError?: Evaluated<boolean>;
  onSsrError?: ((error: SSRError, page: Record<string, unknown>) => unknown) | null;
  ssrBundle?: Evaluated<string | string[] | null>;
  ssrCache?: Evaluated<boolean | Record<string, unknown> | null>;
  ssrRuntime?: Evaluated<string | null>;
  version?: Evaluated<string | number | null>;
  parentController?: Evaluated<string>;
  alwaysIncludeErrorsHash?: Evaluated<boolean | null>;
  xsrfCookieRefresh?: Evaluated<string>;
  convertExternalRedirects?: Evaluated<boolean>;
  convertFragmentRedirects?: Evaluated<boolean>;
  useScriptElementForInitialPage?: Evaluated<boolean>;
  useDataInertiaHeadAttribute?: Evaluated<boolean>;
  serverHead?: Evaluated<boolean | string>;
  metaTitleTemplate?: TitleTemplate | null;
  rootDomId?: Evaluated<string>;
  flashKeys?: Evaluated<readonly string[] | null>;
  precognitionPreventWrites?: Evaluated<boolean>;
  exposeSharedPropKeys?: Evaluated<boolean>;
  cacheStore?: Evaluated<CacheStore | null>;
}

export interface Configuration {
  deepMergeSharedData: unknown;
  defaultRender: unknown;
  layout: unknown;
  encryptHistory: unknown;
  preserveBigIntegers: unknown;
  liveStreamsSecret: unknown;
  ssrEnabled: unknown;
  ssrUrl: unknown;
  ssrRaiseOnError: unknown;
  ssrBundle: unknown;
  ssrCache: unknown;
  ssrRuntime: unknown;
  version: unknown;
  parentController: unknown;
  alwaysIncludeErrorsHash: unknown;
  convertExternalRedirects: unknown;
  convertFragmentRedirects: unknown;
  useScriptElementForInitialPage: unknown;
  useDataInertiaHeadAttribute: unknown;
  serverHead: unknown;
  rootDomId: unknown;
  flashKeys: unknown;
  precognitionPreventWrites: unknown;
  exposeSharedPropKeys: unknown;
}

export class Configuration {
  static readonly DEFAULT_SSR_URL = "http://localhost:13714";
  static readonly XSRF_COOKIE_REFRESH_OPTIONS: readonly string[] = Object.freeze([
    ":always",
    ":lazy",
  ]);

  static readonly DEFAULTS: Readonly<Required<ConfigurationOptions>> = Object.freeze({
    deepMergeSharedData: false,

    defaultRender: false,

    componentPathResolver: ({ path, action }) =>
      `${path}/${action.replace(/\B[A-Z]/g, (hump) => `-${hump}`).toLowerCase()}`,

    propTransformer: ({ props }) => props,

    layout: true,

    encryptHistory: false,

    preserveBigIntegers: false,

    liveStreamsSecret: null,

    ssrEnabled: false,
    ssrUrl: null,
    ssrTimeout: 10,
    ssrRaiseOnError: false,
    onSsrError: null,
    ssrBundle: null,
    ssrCache: null,
    ssrRuntime: null,

    version: null,

    parentController: "::ApplicationController",

    alwaysIncludeErrorsHash: null,

    xsrfCookieRefresh: "always",

    convertExternalRedirects: true,

    convertFragmentRedirects: false,

    useScriptElementForInitialPage: false,

    useDataInertiaHeadAttribute: false,

    serverHead: false,

    metaTitleTemplate: null,

    rootDomId: "app",

    flashKeys: Object.freeze(["notice", "alert"]),

    precognitionPreventWrites: false,

    exposeSharedPropKeys: true,

    cacheStore: null,
  } satisfies Required<ConfigurationOptions>);

  static readonly OPTION_NAMES = Object.freeze(
    Object.keys(this.DEFAULTS),
  ) as readonly (keyof ConfigurationOptions)[];

  static default(): Configuration {
    return new this({ ...this.DEFAULTS, ...this.envOptions() });
  }

  /** @internal */
  private static envOptions(): ConfigurationOptions {
    const hash: Record<string, unknown> = {};
    for (const key of Object.keys(this.DEFAULTS)) {
      const value = ENV[`INERTIA_${underscore(key).toUpperCase()}`];
      if (value == null) continue;

      hash[key] = ["true", "false"].includes(value) ? value === "true" : value;
    }
    return hash;
  }

  /** @internal */
  protected _controller: Controller | null;
  /** @internal */
  protected _options: Record<string, unknown>;

  constructor({
    controller = null,
    ...attrs
  }: ConfigurationOptions & { controller?: Controller | null } = {}) {
    this._controller = controller;
    this._options = {};
    for (const name of Configuration.OPTION_NAMES) {
      if (Object.hasOwn(attrs, name)) this._options[name] = attrs[name];
      delete attrs[name];
    }

    if (Object.keys(attrs).length === 0) return;

    throw new ArgumentError(
      `Unknown options for ${rbModName(this.constructor)}: [${Object.keys(attrs)
        .map((key) => `:${key}`)
        .join(", ")}]`,
    );
  }

  /** @internal */
  protected get controller(): Controller | null {
    return this._controller;
  }

  /** @internal */
  protected set controller(value: Controller | null) {
    this._controller = value;
  }

  /** @internal */
  protected get options(): Record<string, unknown> {
    return this._options;
  }

  bindController(controller: Controller): Configuration {
    const bound = rbObjDup(this) as Configuration;
    bound.controller = controller;
    return bound;
  }

  freeze(): this {
    Object.freeze(this._options);
    return Object.freeze(this);
  }

  mergeBang(config: Configuration): this {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- a frozen receiver raises FrozenError
    update(this._options, config.options);
    return this;
  }

  merge(config: Configuration): Configuration {
    return new Configuration({ ...this._options, ...config.options });
  }

  withDefaults(config: Configuration): this {
    this._options = { ...config.options, ...this._options };
    return this.freeze();
  }

  get componentPathResolver(): ComponentPathResolver {
    return ({ path, action }) =>
      (this._options.componentPathResolver as ComponentPathResolver)({ path, action });
  }

  set componentPathResolver(value: Evaluated<ComponentPathResolver>) {
    hashAset(this._options, "componentPathResolver", value);
  }

  get propTransformer(): PropTransformer {
    return ({ props }) => (this._options.propTransformer as PropTransformer)({ props });
  }

  set propTransformer(value: Evaluated<PropTransformer>) {
    hashAset(this._options, "propTransformer", value);
  }

  get onSsrError(): ConfigurationOptions["onSsrError"] {
    return this._options.onSsrError as ConfigurationOptions["onSsrError"];
  }

  set onSsrError(value: Evaluated<ConfigurationOptions["onSsrError"]>) {
    hashAset(this._options, "onSsrError", value);
  }

  get cacheStore(): CacheStore {
    return (
      rtest(this._options.cacheStore) ? this._options.cacheStore : Trails.cache
    ) as CacheStore;
  }

  set cacheStore(value: Evaluated<CacheStore>) {
    hashAset(this._options, "cacheStore", value);
  }

  get devtools(): DevtoolsConfig {
    return InertiaRails.Devtools!.config();
  }

  get xsrfCookieRefresh(): string {
    let value: unknown = this.evaluateOption(this.options.xsrfCookieRefresh);
    if (rbObjRespondTo(value, "toSym")) value = toSym(value);
    if (Configuration.XSRF_COOKIE_REFRESH_OPTIONS.includes(value as string)) return value as string;

    throw new ArgumentError(
      `Invalid xsrf_cookie_refresh: ${rbInspect(value)}. ` +
        `Expected one of: ${Configuration.XSRF_COOKIE_REFRESH_OPTIONS.map((option) => rbInspect(option)).join(", ")}`,
    );
  }

  set xsrfCookieRefresh(value: Evaluated<string>) {
    hashAset(this._options, "xsrfCookieRefresh", value);
  }

  get ssrTimeout(): number {
    return kernelFloat(this.evaluateOption(this.options.ssrTimeout));
  }

  set ssrTimeout(value: Evaluated<number>) {
    hashAset(this._options, "ssrTimeout", value);
  }

  get headAttribute(): "data-inertia" | "inertia" {
    return rtest(this.serverHead) || rtest(this.useDataInertiaHeadAttribute)
      ? "data-inertia"
      : "inertia";
  }

  get metaProp(): string {
    const value: unknown = this.serverHead;
    if (!rtest(value)) return "_inertia_meta";

    return value === true ? "head" : String(value);
  }

  get metaTitleTemplate(): TitleTemplate | null {
    const value = this.options.metaTitleTemplate;
    if (value == null || rbObjRespondTo(value, "call")) return (value ?? null) as TitleTemplate;

    throw new ArgumentError(`meta_title_template must be callable, got ${rbInspect(value)}`);
  }

  set metaTitleTemplate(value: Evaluated<TitleTemplate | null>) {
    hashAset(this._options, "metaTitleTemplate", value);
  }

  /** @internal */
  private initializeDup(_source: Configuration): void {
    this._options = { ...this._options };
  }

  /** @internal */
  private evaluateOption(value: unknown): unknown {
    if (!rbObjRespondTo(value, "call")) return value;
    if (this.controller == null) return (value as () => unknown)();

    return (value as (this: Controller, controller: Controller) => unknown).call(
      this.controller,
      this.controller,
    );
  }

  static {
    for (const option of this.OPTION_NAMES) {
      const defined = Object.getOwnPropertyDescriptor(this.prototype, option);
      Object.defineProperty(this.prototype, option, {
        configurable: true,
        get:
          defined?.get ??
          function (this: Configuration) {
            return this.evaluateOption(this.options[option]);
          },
        set(this: Configuration, value: unknown) {
          hashAset(this._options, option, value);
        },
      });
    }
  }
}
InertiaRails.Configuration = Configuration;
