import { isPlainObject, ParameterFilter, presence } from "@blazetrails/activesupport";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { partition } from "@blazetrails/ruby-compat/enumerable";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { URI } from "@blazetrails/ruby-compat/uri";
import { Trails } from "@blazetrails/trailties";
import { InertiaRails } from "../namespaces.js";

export const REDACTED = "[REDACTED]";
export const ENCODED_REDACTED = URI.encodeWwwFormComponent(REDACTED);
export const URL_HEADERS: readonly string[] = Object.freeze([
  "location",
  "content-location",
  "referer",
  "refresh",
  "x-inertia-location",
  "x-inertia-redirect",
]);
export const SENSITIVE_PROBE = "inertia-devtools-probe";

export function redactWithLogFilters(value: unknown): unknown {
  return redact(value, logFilter());
}

export function redactExactKeys(value: unknown): unknown {
  return redact(value, new ParameterFilter(exactMatchers(), { mask: REDACTED }));
}

export function redactHeaders(headers: Record<string, unknown>): Record<string, string> {
  const keys = normalize(InertiaRails.Devtools!.config().redactHeaders);

  return Object.fromEntries(
    Object.entries(headers).map(([name, value]) => {
      if (keys.includes(name)) return [name, REDACTED];

      return [
        name,
        [value ?? []]
          .flat()
          .map((part) => {
            part = utf8(part);
            return URL_HEADERS.includes(name) ? redactUrl(part as string) : part;
          })
          .join(", "),
      ];
    }),
  );
}

export function redactUrl(url: string): string {
  try {
    let [base, fragment] = splitOnce(url, "#");
    const parts = splitOnce(base, "?");
    const path = parts[0];
    let query = parts[1];
    if ((query ?? "") === "" && (fragment ?? "") === "") return url;

    const filter = logFilter();
    query = query?.replace(/[^&;]+/g, (pair) =>
      isSensitivePair(pair, filter) ? pair.replace(/=.*/s, () => `=${ENCODED_REDACTED}`) : pair,
    );
    if (fragment?.split(/[?&;]/).some((pair) => isSensitivePair(pair, filter))) fragment = REDACTED;
    base = query == null ? path : `${path}?${query}`;
    return fragment != null ? `${base}#${fragment}` : base;
  } catch (e) {
    if (e instanceof Exception && !(e instanceof StandardError)) throw e;
    return `${url.split(/[?#]/)[0]}?${REDACTED}`;
  }
}

/** @noRailsEquivalent PERMANENT */
function splitOnce(string: string, separator: string): [string, string | undefined] {
  const index = string.indexOf(separator);
  return index === -1 ? [string, undefined] : [string.slice(0, index), string.slice(index + 1)];
}

/** @internal */
export function isSensitivePair(pair: string, filter: ParameterFilter): boolean {
  const [key, value] = splitOnce(pair, "=");
  return value != null && isSensitiveQueryKey(URI.decodeWwwFormComponent(key), filter);
}

/** @internal */
export function redact(value: unknown, filter: ParameterFilter): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redact(item, filter));
  } else if (value instanceof Map || isPlainObject(value)) {
    return filter.filter(value as Record<string, unknown>);
  } else {
    return value;
  }
}

/** @internal */
export function isSensitiveQueryKey(key: string, filter: ParameterFilter): boolean {
  return [...key.matchAll(/[^[\]]+/g)].some(
    ([segment]) => filter.filterParam(segment, SENSITIVE_PROBE) !== SENSITIVE_PROBE,
  );
}

/** @internal */
export function logFilter(): ParameterFilter {
  const filters = [...Trails.application!.config.filterParameters, ...exactMatchers()];
  return new ParameterFilter(filters, { mask: REDACTED });
}

/**
 * @internal
 * @missingRailsCall source — PERMANENT
 */
export function exactMatchers(): RegExp[] {
  const [dotted, plain] = partition(normalize(InertiaRails.Devtools!.config().redactKeys), (key) =>
    key.includes("."),
  );
  return [
    new RegExp(`^(?:${plain.length > 0 ? plain.map(regexpEscape).join("|") : "(?!)"})$`, "i"),
    ...dotted.map((key) => new RegExp(`^${regexpEscape(key)}$`, "i")),
  ];
}

/** @internal */
export function utf8(value: unknown): string {
  const string = String(value);
  return /[^\0-\xff]/.test(string) ? string : forceEncoding(string, Encoding.UTF_8);
}

/** @internal */
export function normalize(keys: string | readonly string[] | null): string[] {
  return [
    ...new Set(
      [keys ?? []]
        .flat()
        .map((key) => presence(String(key).toLowerCase()))
        .filter((key) => key != null),
    ),
  ];
}

export const Redaction = {
  REDACTED,
  ENCODED_REDACTED,
  URL_HEADERS,
  SENSITIVE_PROBE,
  redactWithLogFilters,
  redactExactKeys,
  redactHeaders,
  redactUrl,
};
