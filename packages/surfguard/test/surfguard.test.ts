import type {} from "@blazetrails/vitest-matchers";
import { rbModAncestors } from "@blazetrails/ruby-compat";
import { IPAddr } from "@blazetrails/ruby-compat/ipaddr";
import { Resolv } from "@blazetrails/ruby-compat/resolv";
import { Socket, SocketError } from "@blazetrails/ruby-compat/socket";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Surfguard } from "../lib/surfguard.js";
import { Conformance } from "./support/conformance.js";

const label = (l: string): string => l.replace(/\W+/g, "_");

const BLOCKED = Object.fromEntries(Conformance.cases("blocked").map((e) => [e.label, e.input]));
const ALLOWED = Object.fromEntries(Conformance.cases("allowed").map((e) => [e.label, e.input]));
const LEGACY_NUMERIC_BLOCKED = Object.fromEntries(
  Conformance.cases("legacy_numeric")
    .filter((e) => e.blocked)
    .map((e) => [e.label, e.input]),
);
const MALFORMED_NUMERIC_HOSTS = Conformance.cases("malformed_numeric_hosts").map((e) => e.input);
const NON_HOST_PREFIXES = Conformance.cases("non_host_prefixes").map((e) => e.input);

function stubGetaddresses(map: Record<string, string[]>): void {
  vi.spyOn(Resolv, "getaddresses").mockImplementation(async (host: string) =>
    Object.hasOwn(map, host) ? map[host] : [],
  );
}

function recordGetaddresses(answer: string[]): string[] {
  const dnsQueries: string[] = [];
  vi.spyOn(Resolv, "getaddresses").mockImplementation(async (host: string) => {
    dnsQueries.push(host);
    return answer;
  });
  return dnsQueries;
}

describe("SurfguardTest", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  for (const [l, address] of Object.entries(BLOCKED)) {
    it(`blocks ${label(l)}`, () => {
      expect(
        Surfguard.isBlockedAddress(new IPAddr(address)),
        `expected ${l} (${address}) to be blocked`,
      ).toBeTruthy();
    });
  }

  for (const [l, address] of Object.entries(ALLOWED)) {
    it(`allows ${label(l)}`, () => {
      expect(
        Surfguard.isBlockedAddress(new IPAddr(address)),
        `expected ${l} (${address}) to be allowed`,
      ).toBeFalsy();
    });
  }

  it("conformance corpus verdicts hold under both policies", () => {
    for (const file of ["boundaries", "blocked", "allowed"]) {
      for (const entry of Conformance.cases(file)) {
        for (const [policy, verdict] of Object.entries(entry.policies!)) {
          expect(
            Surfguard.isBlockedAddress(entry.input, { policy: policy as never }),
            `${file}: expected ${entry.label} (${entry.input}) to be ${verdict} under the ${policy} policy`,
          ).toBe(verdict === "blocked");
        }
      }
    }
  });

  it("the two nat64 prefixes do not overlap", () => {
    expect(Surfguard.NAT64_WELL_KNOWN.includes(new IPAddr("64:ff9b:1::1"))).toBeFalsy();
    expect(Surfguard.NAT64_LOCAL_USE.includes(new IPAddr("64:ff9b::1"))).toBeFalsy();
  });

  it("expanded documentation prefix boundaries", () => {
    expect(Surfguard.isBlockedAddress("3fff::")).toBeTruthy();
    expect(Surfguard.isBlockedAddress("3fff:fff:ffff:ffff:ffff:ffff:ffff:ffff")).toBeTruthy();
    expect(Surfguard.isBlockedAddress("3ffe:ffff:ffff:ffff:ffff:ffff:ffff:ffff")).toBeTruthy();
    expect(Surfguard.isBlockedAddress("3fff:1000::")).toBeTruthy();
  });

  it("azure wire server deny is one exact address", () => {
    expect(Surfguard.isBlockedAddress("168.63.129.15")).toBeFalsy();
    expect(Surfguard.isBlockedAddress("168.63.129.16")).toBeTruthy();
    expect(Surfguard.isBlockedAddress("168.63.129.17")).toBeFalsy();
  });

  it("globally reachable ietf assignment carve outs are narrow", () => {
    expect(Surfguard.isBlockedAddress("2001:1::4")).toBeTruthy();
    expect(Surfguard.isBlockedAddress("2001:2:ffff:ffff:ffff:ffff:ffff:ffff")).toBeTruthy();
    expect(Surfguard.isBlockedAddress("2001:3:ffff:ffff:ffff:ffff:ffff:ffff")).toBeFalsy();
    expect(Surfguard.isBlockedAddress("2001:4:111:ffff:ffff:ffff:ffff:ffff")).toBeTruthy();
    expect(Surfguard.isBlockedAddress("2001:4:112:ffff:ffff:ffff:ffff:ffff")).toBeFalsy();
    expect(Surfguard.isBlockedAddress("2001:4:113::")).toBeTruthy();
  });

  it("siit and mapped prefixes do not overlap", () => {
    expect(Surfguard.IPV4_TRANSLATABLE.includes(new IPAddr("::ffff:169.254.169.254"))).toBeFalsy();
  });

  it("ipv4 compatible classification does not depend on obsolete ipaddr api", () => {
    class IpaddrWithoutCompat extends IPAddr {}

    expect(Surfguard.isBlockedAddress(new IpaddrWithoutCompat("::93.184.216.34"))).toBeTruthy();
    expect(
      Surfguard.isBlockedAddress(new IpaddrWithoutCompat("::ffff:93.184.216.34")),
    ).toBeTruthy();
    expect(Surfguard.isBlockedAddress(new IpaddrWithoutCompat("::ffff:0:5db8:d822"))).toBeFalsy();
  });

  it("blocks an unparseable address", () => {
    expect(Surfguard.isBlockedAddress("not-an-ip")).toBeTruthy();
  });

  for (const address of NON_HOST_PREFIXES) {
    it(`blocks non host prefix ${label(address)}`, () => {
      expect(Surfguard.isBlockedAddress(address)).toBeTruthy();
      expect(Surfguard.isBlockedAddress(new IPAddr(address))).toBeTruthy();
    });
  }

  it("allows full width host prefixes", () => {
    expect(Surfguard.isBlockedAddress("93.184.216.34/32")).toBeFalsy();
    expect(Surfguard.isBlockedAddress("2606:2800:220:1:248:1893:25c8:1946/128")).toBeFalsy();
  });

  it("resolvable public ip true for all public", async () => {
    stubGetaddresses({ "example.com": ["93.184.216.34"] });
    expect(await Surfguard.isResolvablePublicIp("https://example.com/path")).toBeTruthy();
  });

  it("resolvable public ip false when any address is blocked", async () => {
    stubGetaddresses({ "rebind.example": ["93.184.216.34", "169.254.169.254"] });
    expect(await Surfguard.isResolvablePublicIp("https://rebind.example")).toBeFalsy();
  });

  it("resolvable public ip false when unresolvable", async () => {
    stubGetaddresses({});
    expect(await Surfguard.isResolvablePublicIp("https://nope.example")).toBeFalsy();
  });

  it("resolve public ips filters blocked and orders ipv4 first", async () => {
    stubGetaddresses({
      "mix.example": ["2606:2800:220:1:248:1893:25c8:1946", "93.184.216.34", "169.254.169.254"],
    });
    expect(await Surfguard.resolvePublicIps("mix.example")).toEqual([
      "93.184.216.34",
      "2606:2800:220:1:248:1893:25c8:1946",
    ]);
  });

  it("resolve public ip returns first public or nil", async () => {
    stubGetaddresses({ "example.com": ["93.184.216.34"] });
    expect(await Surfguard.resolvePublicIp("https://example.com")).toBe("93.184.216.34");
    vi.restoreAllMocks();
    stubGetaddresses({ "bad.example": ["93.184.216.34", "10.0.0.1"] });
    expect(await Surfguard.resolvePublicIp("https://bad.example")).toBeNull();
  });

  it("ip literal hosts skip dns", async () => {
    expect(
      await Surfguard.isResolvablePublicIp("http://169.254.169.254/latest/meta-data/"),
    ).toBeFalsy();
    expect(await Surfguard.isResolvablePublicIp("http://93.184.216.34/")).toBeTruthy();
  });

  it("azure wire server literal is refused by every resolution api", async () => {
    const url = "http://168.63.129.16/machine/?comp=goalstate";

    expect(await Surfguard.resolvePublicIps("168.63.129.16")).toBeEmpty();
    expect(await Surfguard.resolvePublicIp(url)).toBeNull();
    expect(await Surfguard.isResolvablePublicIp(url)).toBeFalsy();
    await expect(Surfguard.enforcePublicIp(url)).rejects.toThrow(Surfguard.Violation);
  });

  it("azure wire server in a dns answer is filtered and refused unpinned", async () => {
    stubGetaddresses({ "azure.example": ["93.184.216.34", "168.63.129.16"] });
    expect(await Surfguard.resolvePublicIps("azure.example")).toEqual(["93.184.216.34"]);
    expect(await Surfguard.resolvePublicIp("https://azure.example")).toBeNull();
    expect(await Surfguard.isResolvablePublicIp("https://azure.example")).toBeFalsy();
    await expect(Surfguard.enforcePublicIp("https://azure.example")).rejects.toThrow(
      Surfguard.Violation,
    );
  });

  for (const [l, host] of Object.entries(LEGACY_NUMERIC_BLOCKED)) {
    it(`legacy numeric ${label(l)} skips dns and is refused`, async () => {
      const dnsQueries = recordGetaddresses(["93.184.216.34"]);

      expect(await Surfguard.resolvePublicIps(host)).toBeEmpty();
      expect(await Surfguard.isResolvablePublicIp(`http://${host}/`)).toBeFalsy();
      await expect(Surfguard.enforcePublicIp(`http://${host}/`)).rejects.toThrow(
        Surfguard.Violation,
      );
      expect(dnsQueries).toBeEmpty();
    });
  }

  it("legacy numeric public address is classified and skips dns", async () => {
    const entry = Conformance.cases("legacy_numeric").find((candidate) => !candidate.blocked)!;
    const dnsQueries = recordGetaddresses(["169.254.169.254"]);

    expect(await Surfguard.resolvePublicIps(entry.input)).toEqual([entry.canonical]);
    expect(await Surfguard.isResolvablePublicIp(`http://${entry.input}/`)).toBeTruthy();
    expect(dnsQueries).toBeEmpty();
  });

  it("numeric parser fault cannot send numeric looking tokens to dns", async () => {
    vi.spyOn(Socket, "getaddrinfo").mockImplementation(() => {
      throw new SocketError("simulated parser fault");
    });
    const dnsQueries = recordGetaddresses(["93.184.216.34"]);

    for (const host of Object.values(LEGACY_NUMERIC_BLOCKED)) {
      expect(await Surfguard.resolvePublicIps(host)).toBeEmpty();
    }
    expect(await Surfguard.resolvePublicIps("not:a:valid:ipv6")).toBeEmpty();
    expect(await Surfguard.resolvePublicIps("example.com")).toEqual(["93.184.216.34"]);
    expect(dnsQueries).toEqual(["example.com"]);
  });

  it("malformed numeric hosts are refused without dns", async () => {
    const dnsQueries = recordGetaddresses(["93.184.216.34"]);

    for (const host of MALFORMED_NUMERIC_HOSTS) {
      expect(await Surfguard.resolvePublicIps(host), host).toBeEmpty();
    }
    expect(dnsQueries).toBeEmpty();
  });

  it("malformed numeric hosts are refused before a loose platform parser", async () => {
    const numericQueries: string[] = [];
    vi.spyOn(Socket, "getaddrinfo").mockImplementation(((host: string) => {
      numericQueries.push(host);
      return [["AF_INET", null, null, "93.184.216.34"]];
    }) as never);
    const dnsQueries = recordGetaddresses(["93.184.216.34"]);

    const url = "http://93.184.216.34./";
    expect(await Surfguard.resolvePublicIps("93.184.216.34.")).toBeEmpty();
    expect(await Surfguard.resolvePublicIp(url)).toBeNull();
    expect(await Surfguard.isResolvablePublicIp(url)).toBeFalsy();
    await expect(Surfguard.enforcePublicIp(url)).rejects.toThrow(Surfguard.Violation);
    expect(numericQueries).toBeEmpty();
    expect(dnsQueries).toBeEmpty();
  });

  it("numeric label hostnames still reach dns", async () => {
    const names = Conformance.cases("dns_hostnames").map((entry) => entry.input);

    stubGetaddresses(Object.fromEntries(names.map((name) => [name, ["93.184.216.34"]])));
    for (const name of names) {
      expect(await Surfguard.resolvePublicIps(name), name).toEqual(["93.184.216.34"]);
    }
  });

  it("non host prefixes are rejected without dns", async () => {
    const dnsQueries = recordGetaddresses(["93.184.216.34"]);

    for (const host of NON_HOST_PREFIXES) {
      expect(await Surfguard.resolvePublicIps(host)).toBeEmpty();
    }
    expect(dnsQueries).toBeEmpty();
  });

  it("full width host prefixes remain valid literals", async () => {
    expect(await Surfguard.resolvePublicIps("93.184.216.34/32")).toEqual(["93.184.216.34"]);
    expect(await Surfguard.resolvePublicIps("2606:2800:220:1:248:1893:25c8:1946/128")).toEqual([
      "2606:2800:220:1:248:1893:25c8:1946",
    ]);
  });

  it("bracketed ipv6 literal host", async () => {
    expect(await Surfguard.isResolvablePublicIp("http://[::1]/")).toBeFalsy();
    expect(await Surfguard.isResolvablePublicIp("http://[fd00:ec2::254]/")).toBeFalsy();
  });

  it("enforce raises on internal", async () => {
    await expect(Surfguard.enforcePublicIp("http://169.254.169.254/")).rejects.toThrow(
      Surfguard.Violation,
    );
  });

  it("enforce passes on public literal", async () => {
    await Surfguard.enforcePublicIp("http://93.184.216.34/");
  });

  it("malformed url is refused", async () => {
    expect(await Surfguard.isResolvablePublicIp("http://")).toBeFalsy();
    expect(await Surfguard.resolvePublicIp("::::not a url")).toBeNull();
  });

  it("unresolvable is not a violation", () => {
    expect(rbModAncestors(Surfguard.Unresolvable)).not.toContain(Surfguard.Violation);
  });

  it("resolve public ip raises unresolvable when nothing resolves", async () => {
    stubGetaddresses({});
    await expect(Surfguard.resolvePublicIp("https://nope.example")).rejects.toThrow(
      Surfguard.Unresolvable,
    );
  });

  it("resolve public ip returns nil when resolved but blocked", async () => {
    stubGetaddresses({ "bad.example": ["169.254.169.254"] });
    expect(await Surfguard.resolvePublicIp("https://bad.example")).toBeNull();
  });

  it("resolve public ips raises unresolvable when nothing resolves", async () => {
    stubGetaddresses({});
    await expect(Surfguard.resolvePublicIps("nope.example")).rejects.toThrow(
      Surfguard.Unresolvable,
    );
  });

  it("resolve public ips returns empty when resolved but all blocked", async () => {
    stubGetaddresses({ "bad.example": ["10.0.0.1", "169.254.169.254"] });
    expect(await Surfguard.resolvePublicIps("bad.example")).toBeEmpty();
  });

  it("enforce raises unresolvable rather than violation", async () => {
    stubGetaddresses({});
    await expect(Surfguard.enforcePublicIp("https://nope.example")).rejects.toThrow(
      Surfguard.Unresolvable,
    );
  });

  it("enforce raises violation on malformed url", async () => {
    await expect(Surfguard.enforcePublicIp("http://")).rejects.toThrow(Surfguard.Violation);
  });

  it("resolver errors resolve to nothing", async () => {
    vi.spyOn(Resolv, "getaddresses").mockImplementation(async () => {
      throw new Resolv.ResolvError();
    });
    await expect(Surfguard.resolvePublicIps("boom.example")).rejects.toThrow(
      Surfguard.Unresolvable,
    );
  });
});
