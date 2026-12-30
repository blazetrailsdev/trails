import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { classModule, include, rbObjDup, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { eachPair, fetch, Hash, hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { Logger } from "@blazetrails/ruby-compat/logger";
import {
  isPlainHash,
  rbFSend,
  rbObjAsString,
  rtest,
  TopLevel,
  writerSpelling,
} from "@blazetrails/ruby-compat/object";
import { stdout as $stdout } from "@blazetrails/ruby-compat/process-adapter";
import { Singleton } from "@blazetrails/ruby-compat/singleton";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { AuthHash } from "./auth-hash.js";
import { AuthenticityError, AuthenticityTokenProtection } from "./authenticity-token-protection.js";
import { FailureEndpoint } from "./failure-endpoint.js";
import { Form } from "./form.js";
import { KeyStore } from "./key-store.js";
import { Strategy } from "./strategy.js";
import { VERSION } from "./version.js";
import type { Builder } from "./builder.js";
import type { Developer } from "./strategies/developer.js";

export class Error extends StandardError {}

export class Strategies {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  declare static Developer: typeof Developer;
}

export class OmniAuth {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  declare static Builder: typeof Builder;

  static get Error(): typeof Error {
    return Error;
  }

  static get Strategies(): typeof Strategies {
    return Strategies;
  }

  static get KeyStore(): typeof KeyStore {
    return KeyStore;
  }

  static get Strategy(): typeof Strategy {
    return Strategy;
  }

  static get Form(): typeof Form {
    return Form;
  }

  static get AuthHash(): typeof AuthHash {
    return AuthHash;
  }

  static get FailureEndpoint(): typeof FailureEndpoint {
    return FailureEndpoint;
  }

  static get AuthenticityError(): typeof AuthenticityError {
    return AuthenticityError;
  }

  static get AuthenticityTokenProtection(): typeof AuthenticityTokenProtection {
    return AuthenticityTokenProtection;
  }

  /** @internal */
  static _strategies: unknown[] | null = null;

  static strategies(): unknown[] {
    return (this._strategies ??= []);
  }

  static get Configuration(): typeof Configuration {
    return Configuration;
  }

  static config(): Configuration {
    return Configuration.instance();
  }

  static configure<T>(block: (config: Configuration) => T): T {
    return block(this.config());
  }

  static logger(): Logger {
    return this.config().logger;
  }

  static mockAuthFor(provider: string): AuthHash | null {
    const mockAuth = this.config().mockAuth;
    const mock = Object.hasOwn(mockAuth, String(provider)) ? mockAuth[String(provider)] : null;
    return rtest(mock) ? mock : (mockAuth["default"] ?? null);
  }

  static get Utils(): typeof Utils {
    return Utils;
  }
}

export declare namespace OmniAuth {
  let VERSION: string;
}

OmniAuth.VERSION = VERSION;

TopLevel.OmniAuth = OmniAuth;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    OmniAuth?: typeof OmniAuth;
  }
}

export type Block = { call(env: Record<string, unknown>): unknown }["call"];
export type Phase = Block | { call(env: Record<string, unknown>): unknown } | null;

export class Configuration {
  declare static instance: () => Configuration;

  /** @internal */
  private static _defaults: Record<string, unknown> | null = null;

  static defaultLogger(): Logger {
    const logger = new Logger($stdout);
    logger.progname = "omniauth";
    return logger;
  }

  static defaults(): Record<string, unknown> {
    if (!Object.hasOwn(this, "_defaults")) this._defaults = null;
    return (this._defaults ??= {
      camelizations: {},
      pathPrefix: "/auth",
      onFailure: OmniAuth.FailureEndpoint,
      failureRaiseOutEnvironments: ["development"],
      requestValidationPhase: OmniAuth.AuthenticityTokenProtection,
      beforeRequestPhase: null,
      afterRequestPhase: null,
      beforeCallbackPhase: null,
      beforeOptionsPhase: null,
      formCss: OmniAuth.Form.DEFAULT_CSS,
      testMode: false,
      logger: this.defaultLogger(),
      allowedRequestMethods: ["post"],
      mockAuth: {
        default: new AuthHash({
          provider: "default",
          uid: "1234",
          info: { name: "Example User" },
        }),
      },
      silenceGetWarning: false,
      allowedHosts: null,
      maxRememberedSignIns: Strategy.SignIns.MAX_REMEMBERED_SIGN_INS,
      maxRememberedParamsBytesize: Strategy.SignIns.MAX_REMEMBERED_PARAMS_BYTESIZE,
    });
  }

  /** @internal */
  _onFailure: Phase = null;
  /** @internal */
  _beforeCallbackPhase: Phase = null;
  /** @internal */
  _beforeOptionsPhase: Phase = null;
  /** @internal */
  _requestValidationPhase: Phase = null;
  /** @internal */
  _beforeRequestPhase: Phase = null;
  /** @internal */
  _afterRequestPhase: Phase = null;
  /** @internal */
  _maxRememberedSignIns: number = null!;
  /** @internal */
  _maxRememberedParamsBytesize: number = null!;

  failureRaiseOutEnvironments: string[] = null!;
  pathPrefix: string | null = null;
  allowedRequestMethods: string[] = null!;
  formCss: string = null!;
  testMode: boolean = null!;
  mockAuth: Record<string, AuthHash> = null!;
  fullHost: unknown = null;
  camelizations: Record<string, string> = null!;
  logger: Logger = null!;
  silenceGetWarning: boolean = null!;
  allowedHosts: unknown = null;

  constructor() {
    for (const [k, v] of Object.entries((this.constructor as typeof Configuration).defaults())) {
      const writer = writerSpelling(k)!;
      if (typeof (this as unknown as Record<string, unknown>)[writer] === "function") {
        rbFSend(this, `${k}=`, v);
      } else {
        (this as unknown as Record<string, unknown>)[k] = v;
      }
    }
  }

  onFailure(block?: Block): Phase {
    if (block != null) {
      return (this._onFailure = block);
    } else {
      return this._onFailure;
    }
  }

  beforeCallbackPhase(block?: Block): Phase {
    if (block != null) {
      return (this._beforeCallbackPhase = block);
    } else {
      return this._beforeCallbackPhase;
    }
  }

  beforeOptionsPhase(block?: Block): Phase {
    if (block != null) {
      return (this._beforeOptionsPhase = block);
    } else {
      return this._beforeOptionsPhase;
    }
  }

  requestValidationPhase(block?: Block): Phase {
    if (block != null) {
      return (this._requestValidationPhase = block);
    } else {
      return this._requestValidationPhase;
    }
  }

  beforeRequestPhase(block?: Block): Phase {
    if (block != null) {
      return (this._beforeRequestPhase = block);
    } else {
      return this._beforeRequestPhase;
    }
  }

  afterRequestPhase(block?: Block): Phase {
    if (block != null) {
      return (this._afterRequestPhase = block);
    } else {
      return this._afterRequestPhase;
    }
  }

  addMock(
    provider: string,
    original: Record<string, unknown> | Map<string, unknown> = {},
  ): AuthHash {
    let mock: Record<string, unknown> | AuthHash = {};
    eachPair(original, (key, val) => {
      (mock as Record<string, unknown>)[rbObjAsString(key)] = isPlainHash(val)
        ? { ...val }
        : val instanceof Hash
          ? val.transformKeys((k) => rbObjAsString(k))
          : val;
    });

    const default_ = fetch<AuthHash>(this.mockAuth, "default");
    mock = default_.merge(mock);
    (mock as AuthHash).set("provider", String(provider));

    return (this.mockAuth[String(provider)] = mock as AuthHash);
  }

  addCamelization(name: string, camelized: string): string {
    return (this.camelizations[String(name)] = String(camelized));
  }

  set maxRememberedSignIns(value: number) {
    if (!(Number.isInteger(value) && value >= 1)) {
      throw new ArgumentError("max_remembered_sign_ins must be an Integer of at least 1");
    }

    this._maxRememberedSignIns = value;
  }

  set maxRememberedParamsBytesize(value: number) {
    if (!(Number.isInteger(value) && value >= 0)) {
      throw new ArgumentError("max_remembered_params_bytesize must be an Integer of at least 0");
    }

    this._maxRememberedParamsBytesize = value;
  }

  get maxRememberedSignIns(): number {
    return this._maxRememberedSignIns;
  }

  get maxRememberedParamsBytesize(): number {
    return this._maxRememberedParamsBytesize;
  }

  setOnFailure(value: Phase): void {
    this._onFailure = value;
  }

  setBeforeCallbackPhase(value: Phase): void {
    this._beforeCallbackPhase = value;
  }

  setBeforeOptionsPhase(value: Phase): void {
    this._beforeOptionsPhase = value;
  }

  setBeforeRequestPhase(value: Phase): void {
    this._beforeRequestPhase = value;
  }

  setAfterRequestPhase(value: Phase): void {
    this._afterRequestPhase = value;
  }

  setRequestValidationPhase(value: Phase): void {
    this._requestValidationPhase = value;
  }
}

include(Configuration, Singleton);

export class Utils {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static formCss(): string {
    return `<style type='text/css'>${OmniAuth.config().formCss}</style>`;
  }

  static deepMerge<H extends object>(
    hash: H,
    otherHash: Record<string, unknown> | Map<string, unknown>,
  ): H {
    const target = rbObjDup(hash);

    eachPair(otherHash, (key, value) => {
      const current = hashAref(hash, key);
      hashAset(
        target,
        key,
        rbObjIsKindOf(current, Hash) && rbObjIsKindOf(value, Hash)
          ? Utils.deepMerge(current as object, value as Record<string, unknown>)
          : value,
      );
    });

    return target;
  }

  static camelize(word: string, firstLetterInUppercase = true): string {
    const camelizations = OmniAuth.config().camelizations;
    const camelized = Object.hasOwn(camelizations, String(word))
      ? camelizations[String(word)]
      : null;
    if (camelized != null) return camelized;

    if (firstLetterInUppercase) {
      const namespaced = String(word).replace(
        /\/(.?)/g,
        (_m, char: string) => `::${char.toUpperCase()}`,
      );
      return namespaced.replace(/(^|_)(.)/g, (_m, _p, char: string) => char.toUpperCase());
    } else {
      const w = Utils.camelize(word);
      return w.slice(0, 1).toLowerCase() + w.slice(1);
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Configuration, null, "OmniAuth::Configuration"],
  [() => Error, null, "OmniAuth::Error"],
  [() => Strategies, null, "OmniAuth::Strategies"],
  [() => Utils, null, "OmniAuth::Utils"],
]);
