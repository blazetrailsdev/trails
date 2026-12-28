import { isBlank, toQuery } from "@blazetrails/activesupport";
import { URI } from "@blazetrails/ruby-compat/uri";

type Params = Record<string, unknown>;

/** @noRailsEquivalent PERMANENT */
export function compactHash(hash: Params): Params {
  return Object.fromEntries(Object.entries(hash).filter(([, value]) => !isBlank(value)));
}

/** @noRailsEquivalent PERMANENT */
export function redirectUri(baseUri: string, params: Params): string {
  const redirectUri = URI.parse(baseUri);
  const query = toQuery(compactHash(params)).replaceAll("+", "%20");
  redirectUri.query = [redirectUri.query, query].filter((part) => part != null).join("&");
  return redirectUri.toString();
}
