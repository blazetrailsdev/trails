import { Hash, eachPair, hashAref } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { rbInspect, rtest } from "@blazetrails/ruby-compat/object";
import { PP } from "@blazetrails/ruby-compat/pp";
import type { Env, Headers } from "./connection.js";

const LOG_LEVELS = ["debug", "info", "warn", "error", "fatal"] as const;
type LogLevel = (typeof LOG_LEVELS)[number];
type LogTarget = Record<LogLevel, (progname: string, block: () => string) => unknown>;
type Sides = boolean | { request?: boolean; response?: boolean };

/** @noRailsEquivalent PERMANENT */
export interface FormatterOptions {
  headers?: Sides;
  bodies?: Sides;
  logLevel?: string;
}

/** @noRailsEquivalent PERMANENT */
export interface LoggerOptions extends FormatterOptions {
  formatter?: new (options: { logger: unknown; options: FormatterOptions }) => Formatter;
}

/** @noRailsEquivalent PERMANENT */
export class Formatter {
  /** @noRailsEquivalent PERMANENT */
  static readonly DEFAULT_OPTIONS: Readonly<Required<FormatterOptions>> = Object.freeze({
    headers: true,
    bodies: false,
    logLevel: "info",
  });

  #logger: LogTarget;
  #filters: [string | RegExp, string][] = [];
  #options: Required<FormatterOptions>;

  /** @noRailsEquivalent PERMANENT */
  constructor({ logger, options }: { logger: unknown; options: FormatterOptions }) {
    this.#logger = logger as LogTarget;
    this.#options = { ...Formatter.DEFAULT_OPTIONS, ...options };
  }

  /** @noRailsEquivalent PERMANENT */
  request(env: Env): void {
    this.#log(
      "request",
      () => `${env.method.toUpperCase()} ${this.#applyFilters(String(env.url))}`,
    );

    if (this.#isLog("headers", "request")) this.#logHeaders("request", env.requestHeaders);
    if (rtest(env.body) && this.#isLog("bodies", "request")) this.#logBody("request", env.body);
  }

  /** @noRailsEquivalent PERMANENT */
  response(env: Env): void {
    this.#log("response", () => `Status ${env.status}`);

    if (this.#isLog("headers", "response")) this.#logHeaders("response", env.responseHeaders!);
    if (rtest(env.body) && this.#isLog("bodies", "response")) this.#logBody("response", env.body);
  }

  /** @noRailsEquivalent PERMANENT */
  filter(filterWord: string | RegExp, filterReplacement: string): void {
    this.#filters.push([filterWord, filterReplacement]);
  }

  #dumpHeaders(headers: Headers): string {
    const lines: string[] = [];
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- headers is a Hash (Map), which eachPair dispatches
    eachPair(headers as unknown as Record<string, string>, (k, v) =>
      lines.push(`${k}: ${rbInspect(v)}`),
    );
    return lines.join("\n");
  }

  /** @noRailsEquivalent PERMANENT */
  dumpBody(body: unknown): string {
    if (typeof body === "string") return body;
    const out = new StringIO();
    if (PP.pp(body, out) instanceof Promise) {
      throw new TypeError("dump_body needs a synchronous pretty_print");
    }
    return out.string();
  }

  #isLog(option: "headers" | "bodies", type: "request" | "response"): boolean {
    const value = this.#options[option];
    return rtest(rbObjIsKindOf(value, Hash) ? hashAref(value as object, type) : value);
  }

  #applyFilters(output: string): string {
    for (const [pattern, replacement] of this.#filters) {
      output = output.replaceAll(
        typeof pattern === "string" || pattern.global
          ? pattern
          : new RegExp(pattern.source, `${pattern.flags}g`),
        replacement,
      );
    }
    return output;
  }

  #log(type: string, block: () => string): void {
    const level = this.#options.logLevel as LogLevel;
    this.#logger[LOG_LEVELS.includes(level) ? level : "info"](type, block);
  }

  #logHeaders(type: string, headers: Headers): void {
    this.#log(type, () => this.#applyFilters(this.#dumpHeaders(headers)));
  }

  #logBody(type: string, body: unknown): void {
    this.#log(type, () => this.#applyFilters(this.dumpBody(body)));
  }
}
