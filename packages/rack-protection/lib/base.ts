import {
  Request,
  Utils,
  type RackEnv,
  type RackHeaders,
  type RackResponse,
} from "@blazetrails/rack";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { find } from "@blazetrails/ruby-compat/enumerable";
import { hashClear } from "@blazetrails/ruby-compat/hash";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { kernelRand } from "@blazetrails/ruby-compat/kernel-rand";
import { Logger, type Logdev } from "@blazetrails/ruby-compat/logger";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbFSend, rbModName, rbProcCall, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { URI } from "@blazetrails/ruby-compat/uri";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- an option hash holds what each middleware reads from it
type OptionValue = any;

/** @noRailsEquivalent PERMANENT */
export type Options = Record<string, OptionValue>;

/** @noRailsEquivalent PERMANENT */
export type Session =
  | Record<string, unknown>
  | {
      get(key: unknown): unknown;
      set(key: unknown, value: unknown): unknown;
      isKey(key: unknown): boolean | Promise<boolean>;
      clear(): unknown;
    };

type Reaction = RackResponse | null;

export class Base {
  static readonly CROSS_SITE_FETCHES: readonly string[] = Object.freeze([
    "cross-site",
    "same-site",
  ]);

  static DEFAULT_OPTIONS: Options = {
    reaction: "defaultReaction",
    logging: true,
    message: "Forbidden",
    encryptor: Digest.SHA1,
    sessionKey: "rack.session",
    status: 403,
    allowEmptyReferrer: true,
    reportKey: "protection.failed",
    htmlTypes: ["text/html", "application/xhtml", "text/xml", "application/xml"],
  };

  readonly app: unknown;
  readonly options: Options;

  static defaultOptions(options: Options): void {
    rbModDefineMethod(this, "defaultOptions", function defaultOptions(this: Base): Options {
      return { ...(rbCallSuper(this, defaultOptions) as Options), ...options };
    });
  }

  static defaultReaction(reaction: string): void {
    const table = this.prototype as unknown as Record<string, unknown>;
    if (typeof table[reaction] !== "function") {
      throw new NameError(
        `undefined method \`${reaction}' for class \`${rbModName(this)}'`,
        reaction,
      );
    }
    table.defaultReaction = table[reaction];
  }

  defaultOptions(): Options {
    return Base.DEFAULT_OPTIONS;
  }

  constructor(app: unknown, options: Options = {}) {
    this.app = app;
    this.options = { ...this.defaultOptions(), ...options };
  }

  isSafe(env: RackEnv): boolean {
    return ["GET", "HEAD", "OPTIONS", "TRACE"].includes(env["REQUEST_METHOD"] as string);
  }

  isAccepts(_env: RackEnv): unknown | Promise<unknown> {
    throw new NotImplementedError(`${rbModName(this.constructor)} implementation pending`);
  }

  async call(env: RackEnv): Promise<RackResponse> {
    let result: Reaction = null;
    const accepts = await this.isAccepts(env);
    if (accepts == null || accepts === false) {
      await this.instrument(env);
      result = await this.react(env);
    }
    return result ?? ((await rbProcCall(this.app, env)) as RackResponse);
  }

  react(env: RackEnv): Reaction | Promise<Reaction>;
  async react(env: RackEnv): Promise<Reaction> {
    const result = await rbFSend(this, this.options.reaction, env);
    if (Array.isArray(result) && result.length === 3) return result as RackResponse;
    return null;
  }

  debug(env: RackEnv, message: string): unknown {
    if (this.options.logging == null || this.options.logging === false) return null;

    const l = (this.options.logger ||
      env["rack.logger"] ||
      new Logger(env["rack.errors"] as Logdev)) as Logger;
    return l.debug(message);
  }

  warn(env: RackEnv, message: string): unknown {
    if (this.options.logging == null || this.options.logging === false) return null;

    const l = (this.options.logger ||
      env["rack.logger"] ||
      new Logger(env["rack.errors"] as Logdev)) as Logger;
    return l.warn(message);
  }

  instrument(env: RackEnv): unknown {
    const i = this.options.instrumenter;
    if (i == null || i === false) return null;

    env["rack.protection.attack"] = rbModName(this.constructor)!.split("::").at(-1)!.toLowerCase();
    return i.instrument("rack.protection", env);
  }

  deny(env: RackEnv): RackResponse {
    this.warn(env, `attack prevented by ${rbModName(this.constructor)}`);
    return [this.options.status, { "content-type": "text/plain" }, [this.options.message]];
  }

  report(env: RackEnv): true {
    this.warn(env, `attack reported by ${rbModName(this.constructor)}`);
    return (env[this.options.reportKey] = true);
  }

  isSession(env: RackEnv): boolean {
    return Object.hasOwn(env, this.options.sessionKey);
  }

  session(env: RackEnv): Session {
    if (this.isSession(env)) return env[this.options.sessionKey] as Session;

    throw new RuntimeError(
      `you need to set up a session middleware *before* ${rbModName(this.constructor)}`,
    );
  }

  async dropSession(env: RackEnv): Promise<unknown> {
    if (!this.isSession(env)) return null;

    await hashClear(this.session(env));

    if (["1", "true"].includes(ENV["RACK_PROTECTION_SILENCE_DROP_SESSION_WARNING"]!)) return null;

    return this.warn(env, `session dropped by ${rbModName(this.constructor)}`);
  }

  referrer(env: RackEnv): string | null {
    try {
      const ref = rbObjAsString(env["HTTP_REFERER"]);
      if (ref.length === 0 && !this.isEmptyReferrerAllowed(env)) return null;

      return URI.parse(ref).host ?? new Request(env).host;
    } catch (e) {
      if (e instanceof URI.InvalidURIError) return null;
      throw e;
    }
  }

  isEmptyReferrerAllowed(env: RackEnv): boolean {
    const allowEmptyReferrer = this.options.allowEmptyReferrer;
    return (
      allowEmptyReferrer != null &&
      allowEmptyReferrer !== false &&
      !Base.CROSS_SITE_FETCHES.includes(env["HTTP_SEC_FETCH_SITE"] as string)
    );
  }

  origin(env: RackEnv): string | null {
    return (env["HTTP_ORIGIN"] ?? env["HTTP_X_ORIGIN"] ?? null) as string | null;
  }

  randomString(secure: unknown = true): string {
    try {
      return secure != null && secure !== false
        ? SecureRandom.hex(16)
        : format("%032x", kernelRand(2n ** 128n - 1n));
    } catch (e) {
      if (e instanceof NotImplementedError) return this.randomString(false);
      throw e;
    }
  }

  encrypt(value: unknown): string {
    return this.options.encryptor.hexdigest(rbObjAsString(value));
  }

  secureCompare(a: string | Uint8Array, b: string | Uint8Array): boolean {
    return Utils.secureCompare(rbObjAsString(a), rbObjAsString(b));
  }

  declare defaultReaction: Base["deny"];

  isHtml(headers: RackHeaders | Record<string, unknown>): boolean {
    const header = find(
      headers instanceof Map ? (headers as Map<string, unknown>) : Object.entries(headers),
      ([k]: [string, unknown]) => k.toLowerCase() === "content-type",
    ) as [string, string] | null;
    if (header == null) return false;

    return this.options.htmlTypes.includes(/^\w+\/\w+/m.exec(header.at(-1)!)?.[0] ?? null);
  }
}

Base.prototype.defaultReaction = Base.prototype.deny;
