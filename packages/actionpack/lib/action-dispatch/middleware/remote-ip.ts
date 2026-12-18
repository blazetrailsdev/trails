import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { Request as RackRequest } from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { IPAddr } from "@blazetrails/ruby-compat/ipaddr";
import { rbInspect, rbProcCall } from "@blazetrails/ruby-compat/object";
import { Request } from "../http/request.js";
import { ActionDispatch } from "../../namespaces.js";

type RackApp = (env: RackEnv) => Promise<RackResponse> | RackResponse;

export class IpSpoofAttackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IpSpoofAttackError";
  }
}

export const TRUSTED_PROXIES: readonly string[] = [
  "127.0.0.0/8",
  "::1",
  "fc00::/7",
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "169.254.0.0/16",
  "fe80::/10",
];

export type Proxy = string | RegExp | IPAddr;

export type CustomProxies =
  | ReadonlyArray<Proxy>
  | ReadonlySet<Proxy>
  | (Iterable<Proxy> & { readonly length?: never });

interface ParsedIp {
  value: bigint;
  bits: 32 | 128;
}
interface ParsedCidr extends ParsedIp {
  prefix: number;
}

function parseIp(s: string): ParsedIp | null {
  if (!s || s.includes("/")) return null;
  if (s.includes(".") && !s.includes(":")) {
    const parts = s.split(".");
    if (parts.length !== 4) return null;
    let v = 0n;
    for (const p of parts) {
      if (!/^\d{1,3}$/.test(p)) return null;
      const n = Number(p);
      if (n > 255) return null;
      v = (v << 8n) | BigInt(n);
    }
    return { value: v, bits: 32 };
  }
  if (!s.includes(":")) return null;
  const dc = s.indexOf("::");
  let parts: string[];
  if (dc !== -1) {
    if (s.indexOf("::", dc + 1) !== -1) return null;
    const hParts = dc === 0 ? [] : s.slice(0, dc).split(":");
    const tParts = dc === s.length - 2 ? [] : s.slice(dc + 2).split(":");
    const missing = 8 - hParts.length - tParts.length;
    if (missing < 0) return null;
    parts = [...hParts, ...new Array<string>(missing).fill("0"), ...tParts];
  } else {
    parts = s.split(":");
  }
  if (parts.length !== 8) return null;
  let v = 0n;
  for (const p of parts) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(p)) return null;
    v = (v << 16n) | BigInt(parseInt(p, 16));
  }
  return { value: v, bits: 128 };
}

function parseCidr(s: string): ParsedCidr | null {
  const slash = s.indexOf("/");
  const ip = parseIp(slash === -1 ? s : s.slice(0, slash));
  if (!ip) return null;
  if (slash === -1) return { ...ip, prefix: ip.bits };
  const prefix = Number(s.slice(slash + 1));
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > ip.bits) return null;
  return { ...ip, prefix };
}

function cidrContains(cidr: ParsedCidr, ip: ParsedIp): boolean {
  if (cidr.bits !== ip.bits) return false;
  if (cidr.prefix === 0) return true;
  const shift = BigInt(cidr.bits - cidr.prefix);
  return cidr.value >> shift === ip.value >> shift;
}

function proxyMatches(proxy: Proxy | null, ipStr: string | undefined): boolean {
  if (proxy == null || ipStr == null) return false;
  if (proxy instanceof RegExp) return proxy.test(ipStr);
  if (proxy instanceof IPAddr) return proxy.caseEquals(ipStr);
  const cidr = parseCidr(proxy);
  const ip = parseIp(ipStr);
  return !!cidr && !!ip && cidrContains(cidr, ip);
}

/** @internal */
class XForwardedForParser extends RackRequest {
  /** @internal */
  // @ts-expect-error TS2425: Rack::Request::Helpers is merged into Request as an interface, so TS sees forwardedPriority as a property
  override forwardedPriority(): Array<"forwarded" | "x_forwarded" | null> {
    return ["x_forwarded"];
  }
}

export class GetIp {
  static XForwardedForParser = XForwardedForParser;

  private readonly req: Request;
  private readonly _checkIp: boolean;
  private readonly proxies: readonly Proxy[];
  private ip: string | null | undefined;

  constructor(req: Request, checkIp: boolean, proxies: readonly Proxy[]) {
    this.req = req;
    this._checkIp = checkIp;
    this.proxies = proxies;
  }

  calculateIp(): string | null {
    const remoteAddrs = this.sanitizeIps(this.ipsFrom(this.req.remoteAddr));
    const remoteAddr = remoteAddrs[remoteAddrs.length - 1];

    const clientIps = this.sanitizeIps(this.ipsFrom(this.req.clientIp)).reverse();
    const forwardedIps = this.sanitizeIps(this.req.forwardedFor ?? []).reverse();

    if (this._checkIp) this.checkIp(clientIps, forwardedIps);

    const ips = [...forwardedIps, ...clientIps].filter((ip) => ip != null);

    return this.filterProxies([...ips, remoteAddr])[0] ?? ips[ips.length - 1] ?? remoteAddr ?? null;
  }

  toString(): string | null {
    return (this.ip ??= this.calculateIp());
  }

  /** @internal */
  private ipsFrom(header: string | undefined): string[] {
    if (!header) return [];
    return header.trim().split(/[,\s]+/);
  }

  /** @internal */
  private raiseSpoofingError(): never {
    let message =
      `IP spoofing attack?! ` +
      `HTTP_CLIENT_IP=${rbInspect(this.req.clientIp)} ` +
      `HTTP_X_FORWARDED_FOR=${rbInspect(this.req.xForwardedFor)}`;
    const forwarded = this.req.getHeader("HTTP_FORWARDED");
    if (forwarded) {
      message += ` HTTP_FORWARDED=${rbInspect(forwarded)}`;
    }
    throw new IpSpoofAttackError(message);
  }

  /** @internal */
  private checkIp(
    clientIps: Array<string | undefined>,
    forwardedIps: Array<string | undefined>,
  ): void {
    const clientLast = clientIps[clientIps.length - 1];
    if (clientLast && forwardedIps[forwardedIps.length - 1] && !forwardedIps.includes(clientLast)) {
      this.raiseSpoofingError();
    }

    if (this.req.getHeader("HTTP_FORWARDED") && this.req.xForwardedFor) {
      const xForwardedIps =
        new XForwardedForParser({ HTTP_X_FORWARDED_FOR: this.req.xForwardedFor }).forwardedFor ??
        [];
      const xForwardedClient = this.filterProxies(this.sanitizeIps(xForwardedIps).reverse())[0];
      const forwardedClient = this.filterProxies(forwardedIps)[0];

      if (xForwardedClient && xForwardedClient !== forwardedClient) {
        this.raiseSpoofingError();
      }
    }
  }

  /** @internal */
  private sanitizeIps(ips: Array<string | undefined>): Array<string | undefined> {
    return ips.filter((ip) => {
      try {
        const range = new IPAddr(ip ?? null).toRange();
        return range.begin!.equals(range.end);
      } catch (e) {
        if (e instanceof ArgumentError) return false;
        throw e;
      }
    });
  }

  /** @internal */
  private filterProxies(ips: Array<string | undefined>): Array<string | undefined> {
    return ips.filter((ip) => !this.proxies.some((proxy) => proxyMatches(proxy, ip)));
  }
}

export class RemoteIp {
  static readonly IpSpoofAttackError = IpSpoofAttackError;
  static readonly TRUSTED_PROXIES = TRUSTED_PROXIES;

  readonly checkIp: boolean;
  readonly proxies: readonly Proxy[];
  private readonly app: RackApp | { call: RackApp };

  constructor(
    app: RackApp | { call: RackApp },
    ipSpoofingCheck = true,
    customProxies?: CustomProxies | null,
  ) {
    this.app = app;
    this.checkIp = ipSpoofingCheck;
    const raw = customProxies as unknown;
    const isBlankScalar =
      raw === false ||
      (typeof raw === "string" && raw.trim() === "") ||
      (raw instanceof String && String(raw).trim() === "");
    if (customProxies == null || isBlankScalar) {
      this.proxies = TRUSTED_PROXIES;
    } else if (
      typeof customProxies !== "string" &&
      !(customProxies instanceof String) &&
      Symbol.iterator in Object(customProxies)
    ) {
      const isEmptyCollection =
        (Array.isArray(customProxies) && customProxies.length === 0) ||
        (customProxies instanceof Set && customProxies.size === 0);
      this.proxies = isEmptyCollection ? TRUSTED_PROXIES : [...customProxies];
    } else {
      throw new ArgumentError(`Setting config.action_dispatch.trusted_proxies to a single value isn't
supported. Please set this to an enumerable instead. For
example, instead of:

config.action_dispatch.trusted_proxies = IPAddr.new("10.0.0.0/8")

Wrap the value in an Array:

config.action_dispatch.trusted_proxies = [IPAddr.new("10.0.0.0/8")]

Note that passing an enumerable will *replace* the default set of trusted proxies.
`);
    }
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const req = new Request(env);
    req.remoteIp = new GetIp(req, this.checkIp, this.proxies);
    return await (rbProcCall(this.app, req.env) as Promise<RackResponse>);
  }
}

ActionDispatch.RemoteIp = RemoteIp;
