import { rbInspect } from "@blazetrails/ruby-compat/object";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { SyntaxError } from "@blazetrails/ruby-compat/syntax-error";
import { Command } from "./substitutions/command.js";
import { Variable } from "./substitutions/variable.js";

export class FormatError extends SyntaxError {}

/** @noRailsEquivalent PERMANENT */
export type Overwrite = boolean | "warn" | null;

type Env = Record<string, string | null | undefined>;

export class Parser {
  static substitutions = [Command, Variable];

  static LINE =
    /(?:(?<![^\n])|^)[ \t\n\v\f\r]*(?<export>export[ \t\n\v\f\r]+)?(?<key>[A-Za-z0-9_.]+)(?:(?:[ \t\n\v\f\r]*=[ \t\n\v\f\r]*?|:[ \t\n\v\f\r]+?)(?<value>[ \t\n\v\f\r]*'(?:\\'|[^'])*'|[ \t\n\v\f\r]*"(?:\\"|[^"])*"|[^#\n]+)?)?[ \t\n\v\f\r]*(?:#[^\n]*)?(?:(?![^\n])|$)/g;

  static QUOTED_STRING = /^(['"])(.*)\1$/s;

  static call(string: string, kwargs: { overwrite?: Overwrite } = {}): Env {
    return new this(string, kwargs).call();
  }

  private string: string;
  private hash: Env;
  private overwrite: Overwrite;

  constructor(string: string, { overwrite = false }: { overwrite?: Overwrite } = {}) {
    this.string = string.replace(/\r\n?/g, "\n");
    this.hash = Object.create(null) as Env;
    this.overwrite = overwrite;
  }

  call(): Env {
    for (const match of this.string.matchAll(Parser.LINE)) {
      const {
        export: exportKeyword,
        key,
        value,
      } = match.groups as Record<string, string | undefined>;

      if (this.isExisting(key!)) {
        this.hash[key!] = ENV[key!];
      } else if (exportKeyword !== undefined && value === undefined) {
        if (!Object.hasOwn(this.hash, key!)) {
          throw new FormatError(`Line ${rbInspect(match[0])} has an unset variable`);
        }
      } else {
        this.hash[key!] = this.parseValue(value ?? "");
      }
    }

    return this.hash;
  }

  /** @internal */
  private isExisting(key: string): boolean {
    return !this.overwrite && key !== "DOTENV_LINEBREAK_MODE" && Object.hasOwn(ENV, key);
  }

  /** @internal */
  private parseValue(value: string): string {
    value = strip(value);
    const lastMatch = Parser.QUOTED_STRING.exec(value);
    value = value.replace(Parser.QUOTED_STRING, "$2");
    const maybeQuote = lastMatch?.[1] ?? null;

    if (maybeQuote === '"') value = this.expandNewlines(value);

    if (maybeQuote !== "'") {
      value = this.unescapeCharacters(value);
      for (const proc of (this.constructor as typeof Parser).substitutions) {
        value = proc.call(value, this.hash);
      }
    }

    return value;
  }

  /** @internal */
  private unescapeCharacters(value: string): string {
    return value.replace(/\\([^$])/g, "$1");
  }

  /** @internal */
  private expandNewlines(value: string): string {
    if ((this.hash["DOTENV_LINEBREAK_MODE"] ?? ENV["DOTENV_LINEBREAK_MODE"]) === "legacy") {
      return value.replaceAll("\\n", "\n").replaceAll("\\r", "\r");
    } else {
      return value.replaceAll("\\n", "\\\\n").replaceAll("\\r", "\\\\r");
    }
  }
}
