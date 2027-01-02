import { sprintf } from "@blazetrails/ruby-compat/kernel-format";
import { stringToSym } from "@blazetrails/ruby-compat/symbol";
import { rbObjAsString, toSym } from "@blazetrails/ruby-compat/object";
import { ArgumentError, ReservedInterpolationKey } from "../exceptions.js";
import { config, reservedKeysPattern } from "../i18n.js";

export const DEFAULT_INTERPOLATION_PATTERNS: readonly RegExp[] = Object.freeze([
  /%%/,
  /%\{([\w|]+)\}/,
  /%<(\w+)>([^\d]*?\d*\.?\d*[bBdiouxXeEfgGcps])/,
]);

const INTERPOLATION_PATTERNS_CACHE = new Map<string, RegExp>();

/** @perf 3x — PERMANENT */
let _lastPatterns: readonly RegExp[] = [];
/** @perf 3x — PERMANENT */
let _lastUnion: RegExp | undefined;

function unionPattern(patterns: readonly RegExp[]): RegExp {
  if (
    _lastUnion &&
    patterns.length === _lastPatterns.length &&
    patterns.every((pattern, i) => pattern === _lastPatterns[i])
  ) {
    return _lastUnion;
  }
  const source = patterns.map((pattern) => `(?:${pattern.source})`).join("|");
  let union = INTERPOLATION_PATTERNS_CACHE.get(source);
  if (!union) {
    union = new RegExp(source, "g");
    INTERPOLATION_PATTERNS_CACHE.set(source, union);
  }
  _lastPatterns = [...patterns];
  _lastUnion = union;
  return union;
}

export function interpolate(string: string, values: unknown): string {
  const reserved = reservedKeysPattern().exec(string);
  if (reserved) throw new ReservedInterpolationKey(toSym(reserved[1]), string);
  if (typeof values !== "object" || values === null || Array.isArray(values)) {
    throw new ArgumentError("Interpolation values must be a Hash.");
  }
  return interpolateHash(string, values as Record<string, unknown>);
}

export function interpolateHash(string: string, values: Record<string, unknown>): string {
  const pattern = unionPattern(config().interpolationPatterns);
  let interpolated = false;

  const interpolatedString = string.replace(pattern, (match, ...args: unknown[]) => {
    const [braced, angled, format] = args.slice(
      0,
      args.findIndex((arg) => typeof arg === "number"),
    ) as (string | undefined)[];
    interpolated = true;
    if (match === "%%") return "%";

    const key = stringToSym(braced ?? angled ?? match.replace(/[%{}]/g, ""));
    let value =
      key.slice(1) in values
        ? values[key.slice(1)]
        : config().missingInterpolationArgumentHandler(key, values, string);
    if (typeof value === "function") value = (value as (v: unknown) => unknown)(values);
    return format ? sprintf(`%${format}`, value) : rbObjAsString(value);
  });

  return interpolated ? interpolatedString : string;
}
