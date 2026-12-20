import "@blazetrails/orm-adapter";
import "@blazetrails/responders";
import { Responder } from "./controllers/responder.js";
import "@blazetrails/warden";
import {
  Dependencies,
  Deprecation,
  SecurityUtils,
  assertValidKeys,
  camelize,
  constantize,
  days,
  hours,
  mattrAccessor,
  mattrReader,
  minutes,
  onLoad,
  underscore,
  weeks,
  type Duration,
} from "@blazetrails/activesupport";
import { flatten, uniqBang } from "@blazetrails/ruby-compat/array";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { LOAD_PATH } from "@blazetrails/ruby-compat/load";
import { constDefined, include } from "@blazetrails/ruby-compat/include";
import { defineAccessorHalf, rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { trTrans } from "@blazetrails/ruby-compat/string/tr";
import { Trails } from "@blazetrails/trailties";
import type { Config as WardenConfig } from "@blazetrails/warden";
import { Helpers } from "./controllers/helpers.js";
import { Delegator } from "./delegator.js";
import "./mapping.js";
import type { Mapping } from "./mapping.js";
import "./models.js";
import "./models/authenticatable.js";
import { Devise as DeviseModule, type DeviseNamespace } from "./namespaces.js";

export const Devise: DeviseNamespace = DeviseModule;

declare module "./namespaces.js" {
  interface DeviseNamespace {
    ALL: string[];
    CONTROLLERS: Record<string, string>;
    ROUTES: Record<string, string>;
    STRATEGIES: Record<string, string>;
    URL_HELPERS: Record<string, (string | null)[]>;
    NO_INPUT: unknown[];
    TRUE_VALUES: unknown[];
    secretKey: string | null;
    rememberableOptions: Record<string, unknown>;
    stretches: number;
    httpAuthenticationKey: string | null;
    authenticationKeys: string[] | Record<string, boolean>;
    requestKeys: string[] | Record<string, boolean>;
    caseInsensitiveKeys: string[];
    stripWhitespaceKeys: string[];
    httpAuthenticatable: boolean | string[];
    httpAuthenticatableOnXhr: boolean;
    paramsAuthenticatable: boolean | string[];
    httpAuthenticationRealm: string;
    emailRegexp: RegExp;
    passwordLength: Range<number>;
    rememberFor: Duration;
    extendRememberPeriod: boolean;
    expireAllRememberMeOnSignOut: boolean;
    allowUnconfirmedAccessFor: Duration | number | null;
    confirmWithin: Duration | null;
    confirmationKeys: string[];
    reconfirmable: boolean;
    timeoutIn: Duration;
    pepper: string | null;
    sendEmailChangedNotification: boolean;
    sendPasswordChangeNotification: boolean;
    scopedViews: boolean;
    lockStrategy: string;
    unlockKeys: string[];
    unlockStrategy: string;
    maximumAttempts: number;
    unlockIn: Duration;
    resetPasswordKeys: string[];
    resetPasswordWithin: Duration;
    signInAfterResetPassword: boolean;
    defaultScope: string | null;
    mailerSender: unknown;
    skipSessionStorage: string[];
    navigationalFormats: string[];
    responder: typeof Responder;
    signOutAllScopes: boolean;
    signOutVia: string | string[];
    parentController: string;
    parentMailer: string;
    routerName: string | null;
    omniauthPathPrefix: string | null;
    cleanUpCsrfTokenOnAuthentication: boolean;
    reloadRoutes: boolean;
    readonly omniauthConfigs: Record<string, unknown>;
    readonly helpers: Set<{ defineHelpers(mapping: Mapping): void }>;
    wardenConfig: WardenConfig | null;
    paranoid: boolean;
    lastAttemptWarning: boolean;
    tokenGenerator: unknown;
    signInAfterChangePassword: boolean;
    /** @internal */
    _mappings: Record<string, Mapping>;
    /** @internal */
    _wardenConfigBlocks: ((config: WardenConfig) => unknown)[];
    /** @internal */
    _wardenConfigured?: boolean | null;
    /** @internal */
    _mailerRef: Getter;
    readonly mappings: Record<string, Mapping>;
    mailer: unknown;
    setup: typeof setup;
    ref: typeof ref;
    availableRouterName: typeof availableRouterName;
    readonly omniauthProviders: string[];
    addMapping: typeof addMapping;
    addModule: typeof addModule;
    warden: typeof warden;
    omniauth: typeof omniauth;
    includeHelpers: typeof includeHelpers;
    regenerateHelpersBang: typeof regenerateHelpersBang;
    configureWardenBang: typeof configureWardenBang;
    friendlyToken: typeof friendlyToken;
    secureCompare: typeof secureCompare;
    deprecator: typeof deprecator;
  }
}

Devise.autoload("Delegator", "devise/delegator");
Devise.autoload("Encryptor", "devise/encryptor");
Devise.autoload("FailureApp", "devise/failure_app");
Devise.loadPath["devise/failure_app"] = () => import("./failure-app.js");
Devise.autoload("OmniAuth", "devise/omniauth");
Devise.loadPath["devise/omniauth"] = () => import("./omniauth.js");
Devise.autoload("Orm", "devise/orm");
Devise.autoload("ParameterFilter", "devise/parameter_filter");
Devise.autoload("ParameterSanitizer", "devise/parameter_sanitizer");
Devise.autoload("TimeInflector", "devise/time_inflector");
Devise.autoload("TokenGenerator", "devise/token_generator");

Devise.Controllers.autoload("Helpers", "devise/controllers/helpers");
Devise.Controllers.autoload("Rememberable", "devise/controllers/rememberable");
Devise.Controllers.autoload("Responder", "devise/controllers/responder");
Devise.Controllers.autoload("ScopedViews", "devise/controllers/scoped_views");
Devise.Controllers.autoload("SignInOut", "devise/controllers/sign_in_out");
Devise.Controllers.autoload("StoreLocation", "devise/controllers/store_location");
Devise.Controllers.autoload("UrlHelpers", "devise/controllers/url_helpers");

Devise.Hooks.autoload("Proxy", "devise/hooks/proxy");

Devise.Mailers.autoload("Helpers", "devise/mailers/helpers");

Devise.Strategies.autoload("Base", "devise/strategies/base");
Devise.Strategies.autoload("Authenticatable", "devise/strategies/authenticatable");

Devise.Test.autoload("ControllerHelpers", "devise/test/controller_helpers");
Devise.Test.autoload("IntegrationHelpers", "devise/test/integration_helpers");

export const ALL: string[] = [];
export const CONTROLLERS: Record<string, string> = {};
export const ROUTES: Record<string, string> = {};
export const STRATEGIES: Record<string, string> = {};
export const URL_HELPERS: Record<string, (string | null)[]> = {};

export const NO_INPUT: unknown[] = [];

export const TRUE_VALUES: unknown[] = [true, 1, "1", "on", "ON", "t", "T", "true", "TRUE"];

Devise.ALL = ALL;
Devise.CONTROLLERS = CONTROLLERS;
Devise.ROUTES = ROUTES;
Devise.STRATEGIES = STRATEGIES;
Devise.URL_HELPERS = URL_HELPERS;
Devise.NO_INPUT = NO_INPUT;
Devise.TRUE_VALUES = TRUE_VALUES;

mattrAccessor.call(Devise, "secretKey");
Devise.secretKey = null;

mattrAccessor.call(Devise, "rememberableOptions");
Devise.rememberableOptions = {};

mattrAccessor.call(Devise, "stretches");
Devise.stretches = 12;

mattrAccessor.call(Devise, "httpAuthenticationKey");
Devise.httpAuthenticationKey = null;

mattrAccessor.call(Devise, "authenticationKeys");
Devise.authenticationKeys = ["email"];

mattrAccessor.call(Devise, "requestKeys");
Devise.requestKeys = [];

mattrAccessor.call(Devise, "caseInsensitiveKeys");
Devise.caseInsensitiveKeys = ["email"];

mattrAccessor.call(Devise, "stripWhitespaceKeys");
Devise.stripWhitespaceKeys = ["email"];

mattrAccessor.call(Devise, "httpAuthenticatable");
Devise.httpAuthenticatable = false;

mattrAccessor.call(Devise, "httpAuthenticatableOnXhr");
Devise.httpAuthenticatableOnXhr = true;

mattrAccessor.call(Devise, "paramsAuthenticatable");
Devise.paramsAuthenticatable = true;

mattrAccessor.call(Devise, "httpAuthenticationRealm");
Devise.httpAuthenticationRealm = "Application";

mattrAccessor.call(Devise, "emailRegexp");
Devise.emailRegexp = /^[^@ \t\r\n\f\v]+@[^@ \t\r\n\f\v]+$/;

mattrAccessor.call(Devise, "passwordLength");
Devise.passwordLength = new Range(6, 128);

mattrAccessor.call(Devise, "rememberFor");
Devise.rememberFor = weeks(2);

mattrAccessor.call(Devise, "extendRememberPeriod");
Devise.extendRememberPeriod = false;

mattrAccessor.call(Devise, "expireAllRememberMeOnSignOut");
Devise.expireAllRememberMeOnSignOut = true;

mattrAccessor.call(Devise, "allowUnconfirmedAccessFor");
Devise.allowUnconfirmedAccessFor = days(0);

mattrAccessor.call(Devise, "confirmWithin");
Devise.confirmWithin = null;

mattrAccessor.call(Devise, "confirmationKeys");
Devise.confirmationKeys = ["email"];

mattrAccessor.call(Devise, "reconfirmable");
Devise.reconfirmable = true;

mattrAccessor.call(Devise, "timeoutIn");
Devise.timeoutIn = minutes(30);

mattrAccessor.call(Devise, "pepper");
Devise.pepper = null;

mattrAccessor.call(Devise, "sendEmailChangedNotification");
Devise.sendEmailChangedNotification = false;

mattrAccessor.call(Devise, "sendPasswordChangeNotification");
Devise.sendPasswordChangeNotification = false;

mattrAccessor.call(Devise, "scopedViews");
Devise.scopedViews = false;

mattrAccessor.call(Devise, "lockStrategy");
Devise.lockStrategy = "failedAttempts";

mattrAccessor.call(Devise, "unlockKeys");
Devise.unlockKeys = ["email"];

mattrAccessor.call(Devise, "unlockStrategy");
Devise.unlockStrategy = "both";

mattrAccessor.call(Devise, "maximumAttempts");
Devise.maximumAttempts = 20;

mattrAccessor.call(Devise, "unlockIn");
Devise.unlockIn = hours(1);

mattrAccessor.call(Devise, "resetPasswordKeys");
Devise.resetPasswordKeys = ["email"];

mattrAccessor.call(Devise, "resetPasswordWithin");
Devise.resetPasswordWithin = hours(6);

mattrAccessor.call(Devise, "signInAfterResetPassword");
Devise.signInAfterResetPassword = true;

mattrAccessor.call(Devise, "defaultScope");
Devise.defaultScope = null;

mattrAccessor.call(Devise, "mailerSender");
Devise.mailerSender = null;

mattrAccessor.call(Devise, "skipSessionStorage");
Devise.skipSessionStorage = ["httpAuth"];

mattrAccessor.call(Devise, "navigationalFormats");
Devise.navigationalFormats = ["*/*", ":html", ":turbo_stream"];

mattrAccessor.call(Devise, "responder");
Devise.responder = Responder;

mattrAccessor.call(Devise, "signOutAllScopes");
Devise.signOutAllScopes = true;

mattrAccessor.call(Devise, "signOutVia");
Devise.signOutVia = "delete";

mattrAccessor.call(Devise, "parentController");
Devise.parentController = "ApplicationController";

mattrAccessor.call(Devise, "parentMailer");
Devise.parentMailer = "ActionMailer::Base";

mattrAccessor.call(Devise, "routerName");
Devise.routerName = null;

mattrAccessor.call(Devise, "omniauthPathPrefix");
Devise.omniauthPathPrefix = null;

mattrAccessor.call(Devise, "cleanUpCsrfTokenOnAuthentication");
Devise.cleanUpCsrfTokenOnAuthentication = true;

mattrAccessor.call(Devise, "reloadRoutes");
Devise.reloadRoutes = true;

Devise._mappings = {};
export function mappings(): Record<string, Mapping> {
  Trails.application?.reloadRoutesUnlessLoaded();
  return Devise._mappings;
}
defineAccessorHalf(Devise, "mappings", { get: mappings });

mattrReader.call(Devise, "omniauthConfigs", { default: {} });

mattrReader.call(Devise, "helpers", { default: new Set() });
Devise.helpers.add(Helpers);

mattrAccessor.call(Devise, "wardenConfig");
Devise.wardenConfig = null;
Devise._wardenConfigBlocks = [];

mattrAccessor.call(Devise, "paranoid");
Devise.paranoid = false;

mattrAccessor.call(Devise, "lastAttemptWarning");
Devise.lastAttemptWarning = true;

mattrAccessor.call(Devise, "tokenGenerator");
Devise.tokenGenerator = null;

mattrAccessor.call(Devise, "signInAfterChangePassword");
Devise.signInAfterChangePassword = true;

export function setup(block: (config: typeof Devise) => void): void {
  block(Devise);
}

export class Getter {
  /** @internal */
  private _name: string;

  constructor(name: string) {
    this._name = name;
  }

  get(): unknown {
    if (rbObjRespondTo(Dependencies, "constantize")) {
      return (Dependencies as unknown as { constantize(name: string): unknown }).constantize(
        this._name,
      );
    } else {
      return constantize(this._name);
    }
  }
}

export function ref(arg: string): Getter {
  if (rbObjRespondTo(Dependencies, "reference")) {
    (Dependencies as unknown as { reference(arg: string): void }).reference(arg);
  }
  return new Getter(arg);
}

export function availableRouterName(): string {
  return Devise.routerName ?? "mainApp";
}

export function omniauthProviders(): string[] {
  return Object.keys(Devise.omniauthConfigs);
}

export function mailer(): unknown {
  return Devise._mailerRef.get();
}

export function setMailer(className: string): void {
  Devise._mailerRef = ref(className);
}
defineAccessorHalf(Devise, "mailer", { get: mailer, set: setMailer as (value: unknown) => void });
Devise.mailer = "Devise::Mailer";

export function addMapping(resource: string, options: Record<string, unknown>): Mapping {
  const mapping = new Devise.Mapping!(resource, options);
  Devise._mappings[mapping.name] = mapping;
  Devise.defaultScope ??= mapping.name;
  for (const h of Devise.helpers) h.defineHelpers(mapping);
  return mapping;
}

export interface AddModuleOptions {
  strategy?: boolean | string;
  model?: boolean | string;
  controller?: boolean | string;
  route?: boolean | string | Record<string, (string | null)[] | string | null>;
  noInput?: boolean;
  insertAt?: number;
}

export function addModule(moduleName: string, options: AddModuleOptions = {}): void {
  assertValidKeys(
    options as Record<string, unknown>,
    "strategy",
    "model",
    "controller",
    "route",
    "noInput",
    "insertAt",
  );

  const insertAt = options.insertAt ?? -1;
  ALL.splice(insertAt < 0 ? ALL.length + insertAt + 1 : insertAt, 0, moduleName);

  let strategy = options.strategy;
  if (strategy != null && strategy !== false) {
    strategy = strategy === true ? moduleName : strategy;
    STRATEGIES[moduleName] = strategy;
  }

  let controller = options.controller;
  if (controller != null && controller !== false) {
    controller = controller === true ? moduleName : controller;
    CONTROLLERS[moduleName] = controller;
  }

  if (options.noInput != null && options.noInput !== false) NO_INPUT.push(strategy ?? null);

  const route = options.route;
  if (route != null && route !== false) {
    let key: string;
    let value: (string | null)[];
    if (route === true) {
      [key, value] = [moduleName, []];
    } else if (typeof route === "string") {
      [key, value] = [route, []];
    } else if (typeof route === "object" && !Array.isArray(route)) {
      [key, value] = [Object.keys(route)[0], flatten(Object.values(route)) as (string | null)[]];
    } else {
      throw new ArgumentError(":route should be true, a Symbol or a Hash");
    }

    URL_HELPERS[key] ??= [];
    URL_HELPERS[key].push(...value);
    uniqBang(URL_HELPERS[key]);

    ROUTES[moduleName] = key;
  }

  if (options.model != null && options.model !== false) {
    const path = options.model === true ? `devise/models/${underscore(moduleName)}` : options.model;
    const camelized = camelize(moduleName);
    Devise.Models!.autoload(camelized, path);
  }

  Devise.Mapping!.addModule(moduleName);
}

export function warden(block: (config: WardenConfig) => unknown): void {
  Devise._wardenConfigBlocks.push(block);
}

export function omniauth(provider: unknown, ...args: unknown[]): void {
  const config = new Devise.OmniAuth!.Config!(provider as string, args);
  Devise.omniauthConfigs[config.strategyName] = config;
}

export function includeHelpers(scope: object): void {
  onLoad("action_controller", function (this: object) {
    if (constDefined(scope, "Helpers")) include(this, (scope as { Helpers: object }).Helpers);
    include(this, (scope as { UrlHelpers: object }).UrlHelpers);
  });

  onLoad("action_view", function (this: object) {
    include(this, (scope as { UrlHelpers: object }).UrlHelpers);
  });
}

export function regenerateHelpersBang(): void {
  Devise.Controllers.UrlHelpers!.removeHelpersBang();
  Devise.Controllers.UrlHelpers!.generateHelpersBang();
}

interface SessionSerializable {
  serializeIntoSession(record: unknown): unknown;
  serializeFromSession(...args: unknown[]): unknown;
}

export function configureWardenBang(): boolean {
  return (Devise._wardenConfigured ||= (() => {
    Devise.wardenConfig!.failureApp = new Delegator();
    Devise.wardenConfig!.defaultScope = Devise.defaultScope;
    Devise.wardenConfig!.intercept401 = false;

    for (const mapping of Object.values(Devise.mappings)) {
      Devise.wardenConfig!.scopeDefaults(mapping.name, { strategies: mapping.strategies });

      Devise.wardenConfig!.serializeIntoSession(mapping.name, (record: unknown) =>
        (mapping.to as unknown as SessionSerializable).serializeIntoSession(record),
      );

      Devise.wardenConfig!.serializeFromSession(mapping.name, (args: unknown[]) =>
        (mapping.to as unknown as SessionSerializable).serializeFromSession(...args),
      );
    }

    Devise._wardenConfigBlocks.map((block) => rbProcCall(block, Devise.wardenConfig));
    return true;
  })());
}

export function friendlyToken(length = 20): string {
  const rlength = Math.floor((length * 3) / 4);
  return trTrans(SecureRandom.urlsafeBase64(rlength), "lIO0", "sxyz", false);
}

export function secureCompare(a: string | null, b: string | null): boolean {
  if (a == null || b == null) return false;
  return SecurityUtils.secureCompare(a, b);
}

let _deprecator: Deprecation | undefined;
export function deprecator(): Deprecation {
  return (_deprecator ??= new Deprecation("5.0", "Devise"));
}

Devise.Getter = Getter;
Devise.setup = setup;
Devise.ref = ref;
Devise.availableRouterName = availableRouterName;
defineAccessorHalf(Devise, "omniauthProviders", { get: omniauthProviders });
Devise.addMapping = addMapping;
Devise.addModule = addModule;
Devise.warden = warden;
Devise.omniauth = omniauth;
Devise.includeHelpers = includeHelpers;
Devise.regenerateHelpersBang = regenerateHelpersBang;
Devise.configureWardenBang = configureWardenBang;
Devise.friendlyToken = friendlyToken;
Devise.secureCompare = secureCompare;
Devise.deprecator = deprecator;

const LIB = File.expandPath(decodeURIComponent(new URL(".", import.meta.url).pathname));
if (!LOAD_PATH.includes(LIB)) LOAD_PATH.push(LIB);
