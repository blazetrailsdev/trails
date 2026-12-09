import { describe, expect, it } from "vitest";
import { ArgumentError } from "../lib/argument-error.js";
import { IPAddr } from "../lib/ipaddr.js";

describe("IPAddr (trails)", () => {
  it("matches Ruby's to_s and prefix", () => {
    const cases: [string, string, number][] = [
      ["192.168.1.5/24", "192.168.1.0", 24],
      ["10.0.0.1", "10.0.0.1", 32],
      ["::1", "::1", 128],
      ["::", "::", 128],
      ["2001:0db8:0000:0000:0000:0000:0000:0001", "2001:db8::1", 128],
      ["2001:db8::/32", "2001:db8::", 32],
      ["::ffff:192.168.1.1", "::ffff:192.168.1.1", 128],
      ["fe80::1:0:0:1", "fe80::1:0:0:1", 128],
      ["1:0:0:2:0:0:0:3", "1:0:0:2::3", 128],
      ["[::1]", "::1", 128],
    ];
    for (const [input, s, prefix] of cases) {
      const ip = new IPAddr(input);
      expect([input, ip.toString(), ip.prefix]).toEqual([input, s, prefix]);
    }
  });

  it("raises an ArgumentError on an invalid address", () => {
    for (const bad of ["", "foo", "1.2.3.256", "1.2.3.4/33", "1::2::3", "1:2:3:4:5:6:7:8:9"]) {
      expect(() => new IPAddr(bad), bad).toThrow(ArgumentError);
    }
  });

  it("compares with == and eql?", () => {
    expect(new IPAddr("10.0.0.0/8").equals(new IPAddr("10.0.0.0/16"))).toBe(true);
    expect(new IPAddr("10.0.0.0/8").eql(new IPAddr("10.0.0.0/16"))).toBe(false);
    expect(new IPAddr("10.0.0.0/8").eql(new IPAddr("10.1.2.3/8"))).toBe(true);
    expect(new IPAddr("::1").equals("::1")).toBe(true);
    expect(new IPAddr("0.0.0.1").equals(1)).toBe(true);
    expect(new IPAddr("0.0.0.1").equals(1.5)).toBe(true);
    expect(new IPAddr("0.0.0.0").equals(null)).toBe(true);
    expect(new IPAddr("0.0.0.1").equals(null)).toBe(false);
    expect(new IPAddr("0.0.0.0/0").includes(null)).toBe(true);
    expect(new IPAddr("192.168.0.1").includes(null)).toBe(false);
    expect(new IPAddr("0.0.0.1").equals({ toI: () => 1n })).toBe(true);
    expect(() => new IPAddr(Infinity, 2)).toThrow("Infinity");
  });

  it("loopback?", () => {
    expect(new IPAddr("127.0.0.1").isLoopback()).toBe(true);
    expect(new IPAddr("127.127.1.1").isLoopback()).toBe(true);
    expect(new IPAddr("0.0.0.0").isLoopback()).toBe(false);
    expect(new IPAddr("192.168.2.0").isLoopback()).toBe(false);
    expect(new IPAddr("255.0.0.0").isLoopback()).toBe(false);
    expect(new IPAddr("::1").isLoopback()).toBe(true);
    expect(new IPAddr("::").isLoopback()).toBe(false);
    expect(new IPAddr("3ffe:505:2::1").isLoopback()).toBe(false);
  });

  it("private?", () => {
    const cases: [string, boolean][] = [
      ["0.0.0.0", false],
      ["127.0.0.1", false],
      ["8.8.8.8", false],
      ["10.0.0.0", true],
      ["10.255.255.255", true],
      ["11.255.1.1", false],
      ["172.15.255.255", false],
      ["172.16.0.0", true],
      ["172.31.255.255", true],
      ["172.32.0.0", false],
      ["190.168.0.0", false],
      ["192.168.0.0", true],
      ["192.168.255.255", true],
      ["192.169.0.0", false],
      ["169.254.0.1", false],
      ["::1", false],
      ["::", false],
      ["fb84:8bf7:e905::1", false],
      ["fc84:8bf7:e905::1", true],
      ["fd84:8bf7:e905::1", true],
      ["fe84:8bf7:e905::1", false],
      ["::ffff:0.0.0.0", false],
      ["::ffff:127.0.0.1", false],
      ["::ffff:8.8.8.8", false],
      ["::ffff:10.0.0.0", true],
      ["::ffff:10.255.255.255", true],
      ["::ffff:11.255.1.1", false],
      ["::ffff:172.15.255.255", false],
      ["::ffff:172.16.0.0", true],
      ["::ffff:172.31.255.255", true],
      ["::ffff:172.32.0.0", false],
      ["::ffff:190.168.0.0", false],
      ["::ffff:192.168.0.0", true],
      ["::ffff:192.168.255.255", true],
      ["::ffff:192.169.0.0", false],
      ["::ffff:169.254.0.1", false],
    ];
    for (const [addr, expected] of cases) expect(new IPAddr(addr).isPrivate()).toBe(expected);
  });

  it("link_local?", () => {
    const cases: [string, boolean][] = [
      ["0.0.0.0", false],
      ["127.0.0.1", false],
      ["10.0.0.0", false],
      ["172.16.0.0", false],
      ["192.168.0.0", false],
      ["169.254.1.1", true],
      ["169.254.254.255", true],
      ["::1", false],
      ["::", false],
      ["fb84:8bf7:e905::1", false],
      ["fe80::dead:beef:cafe:1234", true],
    ];
    for (const [addr, expected] of cases) expect(new IPAddr(addr).isLinkLocal()).toBe(expected);
  });

  it("ipv4_mapped? and mask leave the receiver unchanged", () => {
    expect(new IPAddr("::ffff:192.168.1.2").isIpv4Mapped()).toBe(true);
    expect(new IPAddr("::192.168.1.2").isIpv4Mapped()).toBe(false);
    const ip = new IPAddr("192.168.1.5");
    expect(ip.mask(24).toString()).toBe("192.168.1.0");
    expect(ip.toString()).toBe("192.168.1.5");
  });
});
