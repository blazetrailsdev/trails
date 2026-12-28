import { isBlank } from "@blazetrails/activesupport";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { isPlainHash, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { URI } from "@blazetrails/ruby-compat/uri";

type Params = Record<string, unknown>;

/** @noRailsEquivalent PERMANENT */
export function compactHash(hash: Params): Params {
  return Object.fromEntries(Object.entries(hash).filter(([, value]) => !isBlank(value)));
}

function toQueryParts(value: unknown, key: string): string[] {
  if (Array.isArray(value)) return value.flatMap((v) => toQueryParts(v, `${key}[]`));
  if (value instanceof Map || isPlainHash(value)) {
    const entries = value instanceof Map ? [...value] : Object.entries(value);
    return entries.flatMap(([k, v]) => toQueryParts(v, `${key}[${rbObjAsString(k)}]`)).sort();
  }
  return [`${CGI.escape(key)}=${CGI.escape(rbObjAsString(value))}`];
}

/** @noRailsEquivalent PERMANENT */
export function redirectUri(baseUri: string, params: Params): string {
  const redirectUri = URI.parse(baseUri);
  const query = Object.entries(compactHash(params))
    .map(([key, value]) => toQueryParts(value, key).join("&"))
    .sort()
    .join("&")
    .replaceAll("+", "%20");
  redirectUri.query = [redirectUri.query, query].filter((part) => part != null).join("&");
  return redirectUri.toString();
}
