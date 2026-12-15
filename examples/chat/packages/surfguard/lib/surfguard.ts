import { ArgumentError, IOError, StandardError, SystemCallError } from "@blazetrails/ruby-compat";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { deletePrefix, deleteSuffix } from "@blazetrails/ruby-compat/string/method-table";
import { IPAddr } from "@blazetrails/ruby-compat/ipaddr";
import { Resolv } from "@blazetrails/ruby-compat/resolv";
import { Socket, SocketError } from "@blazetrails/ruby-compat/socket";
import { InvalidURIError, URI } from "@blazetrails/ruby-compat/uri";
import { VERSION } from "./version.js";

type Policy = "default" | "iana_special_use";

class Violation extends StandardError {}
class Unresolvable extends StandardError {}
class InvalidInput extends ArgumentError {}
class InvalidResolverResult extends StandardError {}

const IANA_ALLOCATED_IPV6_UNICAST = Object.freeze(
  [
    "2001::/23",
    "2001:200::/23",
    "2001:400::/23",
    "2001:600::/23",
    "2001:800::/22",
    "2001:c00::/23",
    "2001:e00::/23",
    "2001:1200::/23",
    "2001:1400::/22",
    "2001:1800::/23",
    "2001:1a00::/23",
    "2001:1c00::/22",
    "2001:2000::/19",
    "2001:4000::/23",
    "2001:4200::/23",
    "2001:4400::/23",
    "2001:4600::/23",
    "2001:4800::/23",
    "2001:4a00::/23",
    "2001:4c00::/23",
    "2001:5000::/20",
    "2001:8000::/19",
    "2001:a000::/20",
    "2001:b000::/20",
    "2002::/16",
    "2003::/18",
    "2400::/12",
    "2410::/12",
    "2600::/12",
    "2610::/23",
    "2620::/23",
    "2630::/12",
    "2800::/12",
    "2a00::/12",
    "2a10::/12",
    "2c00::/12",
  ].map((cidr) => Object.freeze(new IPAddr(cidr))),
);

const DISALLOWED_IPV4 = Object.freeze(
  [
    "0.0.0.0/8",
    "10.0.0.0/8",
    "100.64.0.0/10",
    "127.0.0.0/8",
    "168.63.129.16/32",
    "169.254.0.0/16",
    "172.16.0.0/12",
    "192.0.0.0/24",
    "192.0.2.0/24",
    "192.88.99.0/24",
    "192.168.0.0/16",
    "198.18.0.0/15",
    "198.51.100.0/24",
    "203.0.113.0/24",
    "224.0.0.0/4",
    "240.0.0.0/4",
  ].map((cidr) => Object.freeze(new IPAddr(cidr))),
);

const DISALLOWED_IPV6 = Object.freeze(
  [
    "::/128",
    "100::/64",
    "100:0:0:1::/64",
    "2001::/32",
    "2001:2::/48",
    "2001:db8::/32",
    "2002::/16",
    "3fff::/20",
    "5f00::/16",
    "fec0::/10",
    "ff00::/8",
  ].map((cidr) => Object.freeze(new IPAddr(cidr))),
);

const IANA_SPECIAL_USE_IPV4 = Object.freeze(
  [
    "0.0.0.0/8",
    "0.0.0.0/32",
    "10.0.0.0/8",
    "100.64.0.0/10",
    "127.0.0.0/8",
    "169.254.0.0/16",
    "172.16.0.0/12",
    "192.0.0.0/24",
    "192.0.0.0/29",
    "192.0.0.8/32",
    "192.0.0.9/32",
    "192.0.0.10/32",
    "192.0.0.170/32",
    "192.0.0.171/32",
    "192.0.2.0/24",
    "192.31.196.0/24",
    "192.52.193.0/24",
    "192.88.99.0/24",
    "192.88.99.2/32",
    "192.168.0.0/16",
    "192.175.48.0/24",
    "198.18.0.0/15",
    "198.51.100.0/24",
    "203.0.113.0/24",
    "240.0.0.0/4",
    "255.255.255.255/32",
  ].map((cidr) => Object.freeze(new IPAddr(cidr))),
);

const IANA_SPECIAL_USE_IPV6 = Object.freeze(
  [
    "::1/128",
    "::/128",
    "::ffff:0:0/96",
    "64:ff9b::/96",
    "64:ff9b:1::/48",
    "100::/64",
    "100:0:0:1::/64",
    "2001::/23",
    "2001::/32",
    "2001:1::1/128",
    "2001:1::2/128",
    "2001:1::3/128",
    "2001:2::/48",
    "2001:3::/32",
    "2001:4:112::/48",
    "2001:10::/28",
    "2001:20::/28",
    "2001:30::/28",
    "2001:db8::/32",
    "2002::/16",
    "2620:4f:8000::/48",
    "3fff::/20",
    "5f00::/16",
    "fc00::/7",
    "fe80::/10",
  ].map((cidr) => Object.freeze(new IPAddr(cidr))),
);

const IETF_PROTOCOL_ASSIGNMENTS = Object.freeze(new IPAddr("2001::/23"));
const GLOBALLY_REACHABLE_IETF_ASSIGNMENTS = Object.freeze(
  ["2001:3::/32", "2001:4:112::/48"].map((cidr) => Object.freeze(new IPAddr(cidr))),
);
const NAT64_WELL_KNOWN = Object.freeze(new IPAddr("64:ff9b::/96"));
const NAT64_LOCAL_USE = Object.freeze(new IPAddr("64:ff9b:1::/48"));
const IPV4_TRANSLATABLE = Object.freeze(new IPAddr("::ffff:0:0:0/96"));
const IPV4_COMPATIBLE = Object.freeze(new IPAddr("::/96"));

const POLICIES: readonly Policy[] = Object.freeze(["default", "iana_special_use"]);

function validatePolicyBang(policy: Policy): Policy {
  if (POLICIES.includes(policy)) return policy;

  throw new ArgumentError("unknown policy");
}

function normalizeUrl(url: unknown): string {
  if (typeof url !== "string") throw new InvalidInput();

  return ownedString(url);
}

function normalizeHost(host: unknown): IPAddr | string {
  if (host instanceof IPAddr) {
    const ip = copyIpaddr(host);
    if (!isHostAddress(ip)) throw new InvalidInput();

    return ip;
  } else if (typeof host === "string") {
    const text = ownedString(host);
    if (text === "" || new TextEncoder().encode(text).length > Surfguard.MAX_HOST_BYTES) {
      throw new InvalidInput();
    }
    if (text.includes("%")) throw new InvalidInput();

    return text;
  } else {
    throw new InvalidInput();
  }
}

function normalizeIp(value: unknown): IPAddr {
  let ip: IPAddr;
  try {
    if (value instanceof IPAddr) {
      ip = copyIpaddr(value);
    } else if (typeof value === "string") {
      ip = copyIpaddr(new IPAddr(ownedString(value)));
    } else {
      throw new InvalidInput();
    }
  } catch (e) {
    if (e instanceof IPAddr.Error) throw new InvalidInput();
    throw e;
  }
  if (!isHostAddress(ip)) throw new InvalidInput();

  return Object.freeze(ip) as IPAddr;
}

function copyIpaddr(ip: IPAddr): IPAddr {
  const family = ip.family;
  if (typeof family !== "number") throw new InvalidInput();

  let canonicalFamily: number;
  switch (family) {
    case Socket.AF_INET:
      canonicalFamily = Socket.AF_INET;
      break;
    case Socket.AF_INET6:
      canonicalFamily = Socket.AF_INET6;
      break;
    default:
      throw new InvalidInput();
  }

  const integer = ip.toI();
  if (typeof integer !== "bigint") throw new InvalidInput();

  const prefix = ip.prefix;
  const bits = canonicalFamily === Socket.AF_INET ? 32 : 128;
  if (!(prefix >= 0 && prefix <= bits)) throw new InvalidInput();
  if (!(integer >= 0n && integer < 1n << BigInt(bits))) throw new InvalidInput();

  if (ip.toString().includes("%")) throw new InvalidInput();

  return new IPAddr(integer, canonicalFamily).mask(prefix);
}

function ownedString(value: unknown): string {
  if (typeof value !== "string") throw new InvalidInput();

  const text = value;
  if ([...text].some((c) => c.charCodeAt(0) > 0x7f)) throw new InvalidInput();
  if (text.includes("\0")) throw new InvalidInput();

  return text;
}

async function resolve(host: IPAddr | string): Promise<readonly IPAddr[]> {
  try {
    const literals = host instanceof IPAddr ? [host] : numericLiterals(host);
    const raw = literals ?? (await Resolv.getaddresses(host as string));
    return normalizeAnswers(raw);
  } catch (e) {
    if (
      e instanceof Resolv.ResolvError ||
      e instanceof Resolv.ResolvTimeout ||
      e instanceof InvalidResolverResult ||
      e instanceof SocketError ||
      e instanceof SystemCallError ||
      e instanceof IOError
    ) {
      throw new Unresolvable(Surfguard.UNRESOLVABLE_MESSAGE);
    }
    throw e;
  }
}

function normalizeAnswers(raw: unknown): readonly IPAddr[] {
  if (!Array.isArray(raw)) throw new InvalidResolverResult();

  const answers: IPAddr[] = [];
  const seen = new Set<string>();
  let rawCount = 0;
  for (const answer of raw as unknown[]) {
    rawCount += 1;
    if (rawCount > Surfguard.MAX_ADDRESSES) throw new InvalidResolverResult();

    const ip = normalizeResolverAnswer(answer);
    const key = `${ip.family}:${ip.toI()}`;
    if (seen.has(key)) continue;

    seen.add(key);
    answers.push(ip);
  }
  if (answers.length === 0) throw new Unresolvable(Surfguard.UNRESOLVABLE_MESSAGE);

  return Object.freeze(answers);
}

function normalizeResolverAnswer(answer: unknown): IPAddr {
  if (!(typeof answer === "string" || answer instanceof IPAddr)) throw new InvalidResolverResult();

  try {
    return normalizeIp(answer);
  } catch (e) {
    if (e instanceof InvalidInput) throw new InvalidResolverResult();
    throw e;
  }
}

function numericLiterals(host: string): (string | IPAddr)[] | null {
  if (!isValidHostSyntax(host)) throw new InvalidInput();
  if (isMalformedNumericHostCandidate(host)) throw new InvalidInput();

  try {
    const raw = Socket.getaddrinfo(
      host,
      null,
      Socket.AF_UNSPEC,
      Socket.SOCK_STREAM,
      0,
      Socket.AI_NUMERICHOST,
    ) as unknown;
    if (!Array.isArray(raw)) throw new InvalidResolverResult();

    return raw.map((answer: unknown) => {
      if (!Array.isArray(answer)) throw new InvalidResolverResult();

      const address: unknown = answer[3];
      if (typeof address !== "string") throw new InvalidResolverResult();

      return address;
    });
  } catch (e) {
    if (!(e instanceof SocketError)) throw e;
    const literal = ipLiteral(host);
    if (literal) return [literal];

    if (isNumericHostCandidate(host)) throw new InvalidInput();

    return null;
  }
}

function isValidHostSyntax(host: string): boolean {
  if (host.includes(":") || isLegacyIpv4Shape(host) || isFullWidthHostLiteral(host)) return true;

  const absolute = host.endsWith(".");
  const labels = stringSplit(absolute ? host.slice(0, -1) : host, ".", -1);
  if (labels.length === 0 || labels.some((l) => l === "")) return false;

  return labels.every(
    (label) =>
      new TextEncoder().encode(label).length <= 63 &&
      /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label),
  );
}

function isNumericHostCandidate(host: string): boolean {
  return host.includes(":") || isLegacyIpv4Shape(host);
}

function isMalformedNumericHostCandidate(host: string): boolean {
  if (host.includes(":")) return false;

  const core = host.replace(/^[%/]+/, "").match(/^[^%/]*/)![0];
  const labels = core.split(".");
  const malformed = core !== host || labels.some((l) => l === "");
  return malformed && isLegacyIpv4Shape(core) && !isFullWidthHostLiteral(host);
}

function isLegacyIpv4Shape(text: string): boolean {
  const parts = text.split(".").filter((p) => p !== "");
  return (
    parts.length >= 1 &&
    parts.length <= 4 &&
    parts.every((part) => /^(?:0[xX][0-9A-Fa-f]+|[0-9]+)$/.test(part))
  );
}

function isFullWidthHostLiteral(text: string): boolean {
  try {
    return isHostAddress(new IPAddr(text));
  } catch (e) {
    if (e instanceof IPAddr.InvalidAddressError) return false;
    throw e;
  }
}

function ipLiteral(host: string): IPAddr | null {
  try {
    return normalizeIp(host);
  } catch (e) {
    if (e instanceof InvalidInput) return null;
    throw e;
  }
}

function isHostAddress(ip: IPAddr): boolean {
  return ip.prefix === (ip.isIpv4() ? 32 : 128);
}

function hostOf(url: string): IPAddr | string {
  let host: string | null;
  try {
    const uri = URI.parse(url);
    host = uri.host;
  } catch (e) {
    if (e instanceof InvalidURIError) throw new InvalidInput();
    throw e;
  }
  if (host == null || host === "") throw new InvalidInput();
  if (/^\[v[0-9A-F]+\./i.test(host)) throw new InvalidInput();

  return normalizeHost(deleteSuffix(deletePrefix(host, "["), "]"));
}

function isIanaSpecialUse(ip: IPAddr): boolean {
  const ranges = ip.isIpv4() ? IANA_SPECIAL_USE_IPV4 : IANA_SPECIAL_USE_IPV6;
  return ranges.some((range) => range.includes(ip));
}

function isDisallowedIpv4(ip: IPAddr, { policy = "default" }: { policy?: Policy } = {}): boolean {
  return (
    (policy === "iana_special_use" && isIanaSpecialUse(ip)) ||
    ip.isPrivate() ||
    ip.isLoopback() ||
    ip.isLinkLocal() ||
    DISALLOWED_IPV4.some((range) => range.includes(ip))
  );
}

function isDisallowedIpv6(ip: IPAddr): boolean {
  if (GLOBALLY_REACHABLE_IETF_ASSIGNMENTS.some((range) => range.includes(ip))) return false;
  if (ip.isPrivate() || ip.isLoopback() || ip.isLinkLocal()) return true;
  if (IETF_PROTOCOL_ASSIGNMENTS.includes(ip)) return true;
  if (DISALLOWED_IPV6.some((range) => range.includes(ip))) return true;

  return !IANA_ALLOCATED_IPV6_UNICAST.some((range) => range.includes(ip));
}

function embeddedIpv4(ip: IPAddr): IPAddr {
  const v = Number(ip.toI() & 0xffffffffn);
  return new IPAddr([24, 16, 8, 0].map((shift) => Math.floor(v / 2 ** shift) % 256).join("."));
}

export const Surfguard = {
  VERSION,
  Violation,
  Unresolvable,

  UNRESOLVABLE_MESSAGE: "Host could not be resolved",
  BLOCKED_MESSAGE: "Refusing blocked address",
  MALFORMED_MESSAGE: "Refusing malformed address",
  MAX_HOST_BYTES: 255,
  MAX_ADDRESSES: 256,
  POLICIES,

  IANA_ALLOCATED_IPV6_UNICAST,
  DISALLOWED_IPV4,
  DISALLOWED_IPV6,
  IANA_SPECIAL_USE_IPV4,
  IANA_SPECIAL_USE_IPV6,
  IETF_PROTOCOL_ASSIGNMENTS,
  GLOBALLY_REACHABLE_IETF_ASSIGNMENTS,
  NAT64_WELL_KNOWN,
  NAT64_LOCAL_USE,
  IPV4_TRANSLATABLE,
  IPV4_COMPATIBLE,

  POLICY_RANGES: Object.freeze({
    default: Object.freeze({
      allocatedIpv6: IANA_ALLOCATED_IPV6_UNICAST,
      disallowedIpv4: DISALLOWED_IPV4,
      disallowedIpv6: DISALLOWED_IPV6,
    }),
    iana_special_use: Object.freeze({
      ipv4: IANA_SPECIAL_USE_IPV4,
      ipv6: IANA_SPECIAL_USE_IPV6,
    }),
  }),

  async resolvePublicIps(
    host: unknown,
    { policy = "default" }: { policy?: Policy } = {},
  ): Promise<readonly string[]> {
    validatePolicyBang(policy);
    try {
      const addresses = await resolve(normalizeHost(host));
      const publicAddresses = addresses.filter((ip) => !Surfguard.isBlockedAddress(ip, { policy }));
      const ipv4 = publicAddresses.filter((ip) => ip.isIpv4());
      const ipv6 = publicAddresses.filter((ip) => !ip.isIpv4());
      return Object.freeze([...ipv4, ...ipv6].map((ip) => ip.toString()));
    } catch (e) {
      if (e instanceof InvalidInput) return Object.freeze([]);
      throw e;
    }
  },

  async isResolvablePublicIp(
    url: unknown,
    { policy = "default" }: { policy?: Policy } = {},
  ): Promise<boolean> {
    validatePolicyBang(policy);
    try {
      const addresses = await resolve(hostOf(normalizeUrl(url)));
      return !addresses.some((ip) => Surfguard.isBlockedAddress(ip, { policy }));
    } catch (e) {
      if (e instanceof InvalidInput || e instanceof Unresolvable) return false;
      throw e;
    }
  },

  async enforcePublicIp(
    url: unknown,
    { policy = "default" }: { policy?: Policy } = {},
  ): Promise<null> {
    validatePolicyBang(policy);
    let addresses: readonly IPAddr[];
    try {
      addresses = await resolve(hostOf(normalizeUrl(url)));
    } catch (e) {
      if (e instanceof InvalidInput) throw new Violation(Surfguard.MALFORMED_MESSAGE);
      throw e;
    }
    if (addresses.some((ip) => Surfguard.isBlockedAddress(ip, { policy }))) {
      throw new Violation(Surfguard.BLOCKED_MESSAGE);
    }

    return null;
  },

  async resolvePublicIp(
    url: unknown,
    { policy = "default" }: { policy?: Policy } = {},
  ): Promise<string | null> {
    validatePolicyBang(policy);
    try {
      const addresses = await resolve(hostOf(normalizeUrl(url)));
      if (addresses.some((ip) => Surfguard.isBlockedAddress(ip, { policy }))) return null;

      return addresses[0].toString();
    } catch (e) {
      if (e instanceof InvalidInput) return null;
      throw e;
    }
  },

  isBlockedAddress(ip: unknown, { policy = "default" }: { policy?: Policy } = {}): boolean {
    validatePolicyBang(policy);
    let ipaddr: IPAddr;
    try {
      ipaddr = normalizeIp(ip);
    } catch (e) {
      if (e instanceof InvalidInput) return true;
      throw e;
    }

    if (policy === "iana_special_use" && isIanaSpecialUse(ipaddr)) return true;
    if (ipaddr.isIpv4Mapped() || IPV4_COMPATIBLE.includes(ipaddr)) return true;
    if (ipaddr.isIpv4()) return isDisallowedIpv4(ipaddr);
    if (NAT64_LOCAL_USE.includes(ipaddr)) return true;

    if (NAT64_WELL_KNOWN.includes(ipaddr) || IPV4_TRANSLATABLE.includes(ipaddr)) {
      return isDisallowedIpv4(embeddedIpv4(ipaddr), { policy });
    }

    return isDisallowedIpv6(ipaddr);
  },
};
