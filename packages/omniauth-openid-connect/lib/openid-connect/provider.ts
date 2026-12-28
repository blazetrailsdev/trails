import { CGI } from "@blazetrails/ruby-compat/cgi";
import { isPlainHash } from "@blazetrails/ruby-compat/object";
import { rbStrToI } from "@blazetrails/ruby-compat/string/convert";
import { DiscoveryFailed } from "./exception.js";
import { httpClient } from "./http-client.js";

const REL_VALUE = "http://openid.net/specs/connect/1.0/issuer";

function hostAndPort(resource: string): [string, number | bigint | string | null] {
  if (/^https?:\/\//.test(resource)) {
    if (!URL.canParse(resource)) throw new DiscoveryFailed(`"${resource}" is not a valid URL`);
    const { hostname, port } = new URL(resource);
    return [hostname, port === "80" || port === "443" || port === "" ? null : port];
  }
  const [schemeOrHost, hostOrPort, portOrNil] = resource
    .split("@")
    .at(-1)!
    .split("/")[0]
    .split(":");
  if (hostOrPort == null) return [schemeOrHost, null];
  if (/\d+/.test(hostOrPort)) return [schemeOrHost, rbStrToI(hostOrPort)];
  return [hostOrPort, portOrNil == null ? null : rbStrToI(portOrNil)];
}

function endpoint(resource: string): string {
  const [host, port] = hostAndPort(resource);
  const scheme = resource.startsWith("http://") ? "http" : "https";
  const authority = port == null ? host : `${host}:${port}`;
  return `${scheme}://${authority}/.well-known/webfinger?resource=${CGI.escape(resource)}&rel=${CGI.escape(REL_VALUE)}`;
}

/** @noRailsEquivalent PERMANENT */
export const Provider = {
  async discoverBang(identifier: string): Promise<{ issuer: string }> {
    let resource: string;
    if (/^acct:/m.test(identifier) || /https?:\/\//.test(identifier)) resource = identifier;
    else if (identifier.includes("@")) resource = `acct:${identifier}`;
    else resource = `https://${identifier}`;

    const url = endpoint(resource);
    if (!URL.canParse(url)) throw new DiscoveryFailed(`No host to discover "${identifier}" from`);
    const { status, body } = await httpClient.get(url);
    if (status !== 200) throw new DiscoveryFailed(`WebFinger answered with HTTP status ${status}`);

    const links = isPlainHash(body) && Array.isArray(body.links) ? body.links : [];
    const issuer = (links as unknown[]).find((link) => isPlainHash(link) && link.rel === REL_VALUE);
    const href = isPlainHash(issuer) ? issuer.href : null;
    if (typeof href !== "string") throw new DiscoveryFailed("WebFinger found no issuer");
    if (!/^https:\/\//i.test(href)) {
      throw new DiscoveryFailed("WebFinger found an issuer that is not https");
    }
    return { issuer: href };
  },
};
