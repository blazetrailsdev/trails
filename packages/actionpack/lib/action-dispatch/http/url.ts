import { isBlank, mattrAccessor, presence, toParam, toQuery } from "@blazetrails/activesupport";
import { Utils } from "../journey/router/utils.js";
import { Utils as RackUtils } from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbInspect } from "@blazetrails/ruby-compat/object";

const IP_HOST_REGEXP = /\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const HOST_REGEXP = /(^[^:]+:\/\/)?(\[[^\]]+\]|[^:]+)(?::(\d+$))?/;
const PROTOCOL_REGEXP = /^([^:]+)(:)?(\/\/)?$/;

/** @noRailsEquivalent PERMANENT */
export interface UrlOptions {
  host?: string;
  protocol?: string | false | null;
  port?: number | string | false | null;
  scriptName?: string;
  path?: string;
  trailingSlash?: boolean;
  params?: unknown;
  anchor?: unknown;
  user?: string;
  password?: string;
  onlyPath?: boolean;
  tldLength?: number;
  subdomain?: string | boolean | null | { toParam(): string };
  domain?: string;
}

/** @internal */
function namedHost(host: string): boolean {
  return !IP_HOST_REGEXP.test(host);
}

export const DomainExtractor = {
  domainFrom(host: string, tldLength: number): string {
    return host
      .split(".")
      .slice(-(1 + tldLength))
      .join(".");
  },

  subdomainsFrom(host: string, tldLength: number): string[] {
    const parts = host.split(".");
    return parts.slice(0, Math.max(0, parts.length - (tldLength + 1)));
  },
};

export interface DomainExtractorLike {
  domainFrom(host: string, tldLength: number): string;
  subdomainsFrom(host: string, tldLength: number): string[];
}

/** @internal */
function extractDomainFrom(host: string, tldLength: number): string {
  return URL.domainExtractor.domainFrom(host, tldLength);
}

/** @internal */
function extractSubdomainsFrom(host: string, tldLength: number): string[] {
  return URL.domainExtractor.subdomainsFrom(host, tldLength);
}

/** @internal */
function addParams(path: string[], params: unknown): void {
  let hash: Record<string, unknown>;
  if (params && typeof params === "object" && !Array.isArray(params)) {
    hash = { ...(params as Record<string, unknown>) };
  } else {
    hash = { params };
  }
  for (const k of Object.keys(hash)) {
    if (toParam(hash[k]) === null) delete hash[k];
  }
  const query = toQuery(hash);
  if (query.length > 0) path.push(`?${query}`);
}

/** @internal */
function addAnchor(path: string[], anchor: unknown): void {
  if (anchor !== null && anchor !== undefined && anchor !== false) {
    const p = toParam(anchor);
    path.push(`#${Utils.escapeFragment(String(p ?? ""))}`);
  }
}

/** @internal */
function normalizeProtocol(protocol: string | false | null | undefined): string {
  if (protocol === null || protocol === undefined) {
    return URL.secureProtocol ? "https://" : "http://";
  }
  if (protocol === false || protocol === "//") return "//";
  if (typeof protocol === "string") {
    const m = protocol.match(PROTOCOL_REGEXP);
    if (m) return `${m[1]}://`;
  }
  throw new ArgumentError(`Invalid :protocol option: ${rbInspect(protocol)}`);
}

/** @internal */
function normalizeHost(_host: string, options: UrlOptions): string {
  if (!namedHost(_host)) return _host;

  const tldLength = options.tldLength ?? URL.tldLength;
  const subdomain = fetch<UrlOptions["subdomain"]>(
    options as Record<string, unknown>,
    "subdomain",
    true,
  );
  const domain = options.domain;

  let host = "";
  if (subdomain === true) {
    if (domain === null || domain === undefined) return _host;
    host += extractSubdomainsFrom(_host, tldLength).join(".");
  } else if (subdomain != null && subdomain !== false) {
    host += String(toParam(subdomain) ?? "");
  }
  if (host.length > 0) host += ".";
  host += domain ?? extractDomainFrom(_host, tldLength);
  return host;
}

/** @internal */
function normalizePort(
  port: number | string | false | null | undefined,
  protocol: string,
): number | string | null | undefined {
  if (port == null || port === false) return;

  switch (protocol) {
    case "//":
      return port;
    case "https://":
      return toI(port) === 443 ? null : port;
    default:
      return toI(port) === 80 ? null : port;
  }
}

/** @internal */
function buildHostUrl(
  host: string,
  port: number | string | false | null | undefined,
  protocol: string | false | null | undefined,
  options: UrlOptions,
  path: string,
): string {
  let protocolFromHost: string | null | undefined;
  const match = host.match(HOST_REGEXP);
  if (match) {
    if (protocol == null) protocolFromHost = match[1];
    host = match[2];
    if (!("port" in options)) port = match[3] ?? null;
  }

  const normalizedProtocol = protocolFromHost || normalizeProtocol(protocol);
  host = normalizeHost(host, options);
  const normalizedPort = normalizePort(port, normalizedProtocol);

  let result = normalizedProtocol;

  if (options.user && options.password) {
    result += `${RackUtils.escape(options.user)}:${RackUtils.escape(options.password)}@`;
  }

  result += host;

  if (normalizedPort != null) result += ":" + String(normalizedPort);

  result += path;
  return result;
}

export class URL {
  declare static secureProtocol: boolean;
  declare static tldLength: number;
  declare secureProtocol: boolean;
  declare tldLength: number;
  declare static domainExtractor: DomainExtractorLike;
  declare domainExtractor: DomainExtractorLike;
  static DomainExtractor = DomainExtractor;

  static {
    mattrAccessor.call(this, "secureProtocol", { default: false });
    mattrAccessor.call(this, "tldLength", { default: 1 });
    mattrAccessor.call(this, "domainExtractor", { default: DomainExtractor });
  }

  static extractDomain(host: string, tldLength: number): string | null {
    return namedHost(host) ? extractDomainFrom(host, tldLength) : null;
  }

  static extractSubdomains(host: string, tldLength: number): string[] {
    return namedHost(host) ? extractSubdomainsFrom(host, tldLength) : [];
  }

  static extractSubdomain(host: string, tldLength: number): string {
    return URL.extractSubdomains(host, tldLength).join(".");
  }

  static urlFor(options: UrlOptions): string {
    return options.onlyPath ? URL.pathFor(options) : URL.fullUrlFor(options);
  }

  static fullUrlFor(options: UrlOptions): string {
    const { host, protocol, port } = options;
    if (!host) {
      throw new ArgumentError(
        "Missing host to link to! Please provide the :host parameter, set default_url_options[:host], or set :only_path to true",
      );
    }
    return buildHostUrl(host, port, protocol, options, URL.pathFor(options));
  }

  static pathFor(options: UrlOptions): string {
    let path = (options.scriptName ?? "").replace(/\/$/, "");
    if ("path" in options) path += options.path;
    if (options.trailingSlash && isBlank(path)) path = "/";

    const parts: string[] = [path];
    if ("params" in options) addParams(parts, options.params);
    if ("anchor" in options) addAnchor(parts, options.anchor);
    return parts.join("");
  }

  declare protected getHeader: (name: string) => unknown;
  declare protected ssl: boolean;
  declare protected xForwardedHost: string | undefined;
  declare protected serverName: string | undefined;
  declare protected fullpath: string;
  /** @internal */
  declare protected _protocol: string | null;
  /** @internal */
  declare protected _port: number | null;

  get url(): string {
    return this.protocol + this.hostWithPort() + this.fullpath;
  }

  get protocol(): string {
    return (this._protocol ??= this.ssl ? "https://" : "http://");
  }

  get rawHostWithPort(): string {
    const forwarded = presence(this.xForwardedHost);
    if (forwarded != null) {
      return forwarded.split(/,\s?/).at(-1)!;
    } else {
      return (
        (this.getHeader("HTTP_HOST") as string | undefined) ??
        `${this.serverName ?? ""}:${this.getHeader("SERVER_PORT") ?? ""}`
      );
    }
  }

  get host(): string {
    return this.rawHostWithPort.replace(/:\d+$/, "");
  }

  hostWithPort(): string {
    return `${this.host}${this.portString}`;
  }

  get port(): number {
    if (this._port == null) {
      const match = this.rawHostWithPort.match(/:(\d+)$/);
      this._port = match ? Number(toI(match[1])) : this.standardPort;
    }
    return this._port;
  }

  get standardPort(): number {
    if ("https://" === this.protocol) {
      return 443;
    } else {
      return 80;
    }
  }

  get isStandardPort(): boolean {
    return this.port === this.standardPort;
  }

  get optionalPort(): number | null {
    return this.isStandardPort ? null : this.port;
  }

  get portString(): string {
    return this.isStandardPort ? "" : `:${this.port}`;
  }

  get serverPort(): number {
    return Number(toI(this.getHeader("SERVER_PORT")));
  }

  domain(tldLength: number = URL.tldLength): string | null {
    return URL.extractDomain(this.host, tldLength);
  }

  subdomains(tldLength: number = URL.tldLength): string[] {
    return URL.extractSubdomains(this.host, tldLength);
  }

  subdomain(tldLength: number = URL.tldLength): string {
    return URL.extractSubdomain(this.host, tldLength);
  }
}
