import { Config, SentinelConfig } from "@blazetrails/redis-client";
import { classModule, prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { scrub } from "@blazetrails/ruby-compat/string/scrub";
import { VERSION } from "./version.js";

type Prelude = readonly (readonly string[])[];

const MARKER = "redis-rb_v";
const LIB_NAME = "redis-rb";
const SEPARATOR = ";";
const OWN_INFO = `${MARKER}${VERSION}`;
const OWN_PREFIX = `${OWN_INFO}${SEPARATOR}`;
const INVALID_CHARS = /(?:[^!-~]|[()])+/;

const EDGE_INVALID_CHARS = new RegExp(
  `^(?:${INVALID_CHARS.source})|(?:${INVALID_CHARS.source})$`,
  "gu",
);
const ALL_INVALID_CHARS = new RegExp(INVALID_CHARS.source, "gu");

export class LibIdentity {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly MARKER = MARKER;
  static readonly LIB_NAME = LIB_NAME;
  static readonly SEPARATOR = SEPARATOR;
  static readonly OWN_INFO = OWN_INFO;
  static readonly OWN_PREFIX = OWN_PREFIX;
  static readonly INVALID_CHARS = INVALID_CHARS;

  static driverInfo<T>(downstream: T | null = null): T | string {
    if (downstream == null) return OWN_INFO;
    else if (typeof downstream === "string") return this.combine(downstream);
    else if (Array.isArray(downstream)) return this.combine(downstream.join(SEPARATOR));
    else return downstream;
  }

  static isOurs(info: unknown): info is string {
    return typeof info === "string" && (info === OWN_INFO || info.startsWith(OWN_PREFIX));
  }

  static setinfoCommands(info: string): Prelude {
    return Object.freeze([
      Object.freeze(["CLIENT", "SETINFO", "LIB-NAME", this.libName(info)]),
      Object.freeze(["CLIENT", "SETINFO", "LIB-VER", VERSION]),
    ]);
  }

  /** @internal */
  private static combine(downstream: string): string {
    downstream = scrub(downstream, " ")
      .replace(EDGE_INVALID_CHARS, "")
      .replace(ALL_INVALID_CHARS, "_");
    return downstream === "" ? OWN_INFO : `${OWN_PREFIX}${downstream}`;
  }

  /** @internal */
  private static libName(info: string): string {
    const downstream = info === OWN_INFO ? null : info.slice(OWN_PREFIX.length);
    return downstream === null || downstream === "" ? LIB_NAME : `${LIB_NAME}(${downstream})`;
  }

  declare readonly driverInfo: unknown;

  connectionPrelude(): Prelude {
    const prelude = rbCallSuper(this, LibIdentity.prototype.connectionPrelude) as Prelude;
    const info = this.driverInfo;
    if (!LibIdentity.isOurs(info)) return prelude;

    return Object.freeze([...prelude, ...LibIdentity.setinfoCommands(info)]);
  }
}

prepend(Config, LibIdentity);
prepend(SentinelConfig, LibIdentity);
