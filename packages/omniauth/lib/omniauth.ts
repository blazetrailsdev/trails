import { classModule, include, rbObjDup } from "@blazetrails/ruby-compat/include";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { isPlainHash, rbFSend, TopLevel, writerSpelling } from "@blazetrails/ruby-compat/object";
import { stdout as $stdout } from "@blazetrails/ruby-compat/process-adapter";
import { Singleton } from "@blazetrails/ruby-compat/singleton";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { AuthenticityTokenProtection } from "./authenticity-token-protection.js";
import { FailureEndpoint } from "./failure-endpoint.js";
import { Form } from "./form.js";
import { VERSION } from "./version.js";

export class Error extends StandardError {}

type Block = (...args: never[]) => unknown;
type Phase = Block | { call(env: Record<string, unknown>): unknown } | null;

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
    return (this._defaults ??= {
      camelizations: {},
      pathPrefix: "/auth",
      onFailure: FailureEndpoint,
      failureRaiseOutEnvironments: ["development"],
      requestValidationPhase: AuthenticityTokenProtection,
      beforeRequestPhase: null,
      afterRequestPhase: null,
      beforeCallbackPhase: null,
      beforeOptionsPhase: null,
      formCss: Form.DEFAULT_CSS,
      testMode: false,
      logger: this.defaultLogger(),
      allowedRequestMethods: ["post"],
      silenceGetWarning: false,
      allowedHosts: null,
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

  failureRaiseOutEnvironments: string[] = null!;
  pathPrefix: string | null = null;
  allowedRequestMethods: string[] = null!;
  formCss: string = null!;
  testMode: boolean = null!;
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

  addCamelization(name: string, camelized: string): string {
    return (this.camelizations[String(name)] = String(camelized));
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
    return `<style type='text/css'>${OmniAuth.config.formCss}</style>`;
  }

  static deepMerge(
    hash: Record<string, unknown>,
    otherHash: Record<string, unknown>,
  ): Record<string, unknown> {
    const target = rbObjDup(hash);

    for (const [key, value] of Object.entries(otherHash)) {
      const current = hash[key];
      target[key] =
        isPlainHash(current) && isPlainHash(value) ? Utils.deepMerge(current, value) : value;
    }

    return target;
  }

  static camelize(word: string, firstLetterInUppercase = true): string {
    const camelized = OmniAuth.config.camelizations[String(word)];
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

export class OmniAuth {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly VERSION = VERSION;
  static readonly Error = Error;
  static readonly Configuration = Configuration;
  static readonly Utils = Utils;
  static readonly Form = Form;
  static readonly FailureEndpoint = FailureEndpoint;
  static readonly AuthenticityTokenProtection = AuthenticityTokenProtection;

  /** @internal */
  private static _strategies: unknown[] | null = null;

  static get strategies(): unknown[] {
    return (this._strategies ??= []);
  }

  static get config(): Configuration {
    return Configuration.instance();
  }

  static configure(block: (config: Configuration) => void): void {
    block(this.config);
  }

  static get logger(): Logger {
    return this.config.logger;
  }
}

TopLevel.OmniAuth = OmniAuth;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    OmniAuth?: typeof OmniAuth;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Configuration, null, "OmniAuth::Configuration"],
  [() => Error, null, "OmniAuth::Error"],
  [() => Utils, null, "OmniAuth::Utils"],
]);
