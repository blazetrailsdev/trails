import { afterEach, describe, expect, it, vi } from "vitest";
import { Resolv } from "@blazetrails/ruby-compat";
import { Surfguard } from "@blazetrails/surfguard";
import "../../test-helper.ts";
import {
  PrivateNetworkGuard,
  Violation,
} from "../../../lib/restricted-http/private-network-guard.ts";

function assertPrivateIp(address: string): void {
  expect(
    PrivateNetworkGuard.isPrivateIp(address),
    `Expected ${address} to be classified as private`,
  ).toBe(true);
}

describe("RestrictedHTTP::PrivateNetworkGuardTest", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("private_ip? returns true for 'This' network (RFC1700)", () => {
    assertPrivateIp("0.0.0.0");
    assertPrivateIp("0.255.255.255");
  });

  it("private_ip? returns true for loopback addresses", () => {
    assertPrivateIp("127.0.0.0");
    assertPrivateIp("127.0.0.1");
    assertPrivateIp("127.255.255.255");
  });

  it("private_ip? returns true for RFC1918 private addresses", () => {
    assertPrivateIp("10.0.0.0");
    assertPrivateIp("10.255.255.255");
    assertPrivateIp("172.16.0.0");
    assertPrivateIp("172.31.255.255");
    assertPrivateIp("192.168.0.0");
    assertPrivateIp("192.168.255.255");
  });

  it("private_ip? returns true for link-local addresses", () => {
    assertPrivateIp("169.254.0.1");
    assertPrivateIp("169.254.169.254");
    assertPrivateIp("169.254.255.255");
  });

  it("private_ip? returns false for public addresses", () => {
    expect(PrivateNetworkGuard.isPrivateIp("93.184.216.34")).toBeFalsy();
    expect(PrivateNetworkGuard.isPrivateIp("8.8.8.8")).toBeFalsy();
  });

  it("private_ip? returns true for IPv4-mapped IPv6 addresses with private IPs", () => {
    assertPrivateIp("::ffff:192.168.1.1");
    assertPrivateIp("::ffff:10.0.0.1");
    assertPrivateIp("::ffff:172.16.0.1");
  });

  it("private_ip? returns true for IPv4-mapped IPv6 addresses with link-local IPs", () => {
    assertPrivateIp("::ffff:169.254.169.254");
  });

  it("private_ip? returns true for IPv4-mapped IPv6 addresses even with public IPs", () => {
    assertPrivateIp("::ffff:93.184.216.34");
  });

  it("private_ip? returns true for IPv4-compatible IPv6 addresses with private IPs", () => {
    assertPrivateIp("::192.168.1.1");
    assertPrivateIp("::10.0.0.1");
  });

  it("private_ip? returns true for IPv4-compatible IPv6 addresses with link-local IPs", () => {
    assertPrivateIp("::169.254.169.254");
  });

  it("private_ip? returns true for IPv4-compatible IPv6 addresses even with public IPs", () => {
    assertPrivateIp("::93.184.216.34");
  });

  it("private_ip? returns true for carrier-grade NAT addresses (RFC6598)", () => {
    assertPrivateIp("100.64.0.1");
    assertPrivateIp("100.127.255.255");
  });

  it("private_ip? returns true for NAT64 addresses embedding a private IPv4", () => {
    assertPrivateIp("64:ff9b::a9fe:a9fe");
    assertPrivateIp("64:ff9b::a00:5");
  });

  it("private_ip? returns true for the whole local-use NAT64 block (RFC8215)", () => {
    assertPrivateIp("64:ff9b:1::a00:1");
    assertPrivateIp("64:ff9b:1::808:808");
    assertPrivateIp("64:ff9b:1:ffff::1");
  });

  it("private_ip? returns true for SIIT IPv4-translated addresses (RFC2765)", () => {
    assertPrivateIp("::ffff:0:169.254.169.254");
    assertPrivateIp("::ffff:0:a9fe:a9fe");
    assertPrivateIp("::ffff:0:127.0.0.1");
    assertPrivateIp("::ffff:0:192.168.0.1");
  });

  it("private_ip? returns false for NAT64 addresses embedding a public IPv4", () => {
    expect(PrivateNetworkGuard.isPrivateIp("64:ff9b::808:808")).toBeFalsy();
  });

  it("private_ip? returns true for 6to4 and Teredo transition addresses", () => {
    assertPrivateIp("2002:a9fe:a9fe::");
    assertPrivateIp("2001::1");
  });

  it("private_ip? returns true for IPv6 loopback, ULA, and link-local", () => {
    assertPrivateIp("::1");
    assertPrivateIp("fd00:ec2::254");
    assertPrivateIp("fe80::1");
  });

  it("private_ip? returns true for IPv6 multicast, documentation, and benchmarking ranges", () => {
    assertPrivateIp("ff02::1");
    assertPrivateIp("2001:db8::1");
    assertPrivateIp("2001:2::1");
  });

  it("private_ip? returns false for public IPv6 addresses", () => {
    expect(PrivateNetworkGuard.isPrivateIp("2606:4700:4700::1111")).toBeFalsy();
  });

  it("private_ip? returns true for invalid addresses", () => {
    expect(PrivateNetworkGuard.isPrivateIp("not-an-ip")).toBeTruthy();
    expect(PrivateNetworkGuard.isPrivateIp("")).toBeTruthy();
  });

  it("resolve raises Violation for private hostname", async () => {
    vi.spyOn(Resolv, "getaddresses").mockResolvedValue(["192.168.1.1"]);
    await expect(PrivateNetworkGuard.resolve("private.example.com")).rejects.toThrow(Violation);
  });

  it("resolve returns IP for public hostname", async () => {
    vi.spyOn(Resolv, "getaddresses").mockResolvedValue(["93.184.216.34"]);
    expect(await PrivateNetworkGuard.resolve("example.com")).toBe("93.184.216.34");
  });

  it("resolve raises Unresolvable, not Violation, when the host resolves to nothing", async () => {
    vi.spyOn(Resolv, "getaddresses").mockResolvedValue([]);
    await expect(PrivateNetworkGuard.resolve("nxdomain.example.com")).rejects.toThrow(
      Surfguard.Unresolvable,
    );
  });
});
