import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Time } from "@blazetrails/date";
import { hours, TimeWithZone } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ROTP } from "../lib/rotp.js";
import { VERSION } from "../lib/version.js";
import { freeze } from "./spec-helper.js";

const SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Base32", () => {
  it("round-trips every byte value and every length from 1 to 64", () => {
    const every = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(ROTP.Base32.decode(ROTP.Base32.encode(every))).toEqual(every);
    for (let n = 1; n <= 64; n++) {
      const bytes = crypto.getRandomValues(new Uint8Array(n));
      expect(ROTP.Base32.decode(ROTP.Base32.encode(bytes))).toEqual(bytes);
    }
  });

  it("ignores case, and refuses a space", () => {
    expect(ROTP.Base32.decode("y6y5zcac7nabchsj")).toEqual(ROTP.Base32.decode("Y6Y5ZCAC7NABCHSJ"));
    expect(() => ROTP.Base32.decode("Y6Y5 ZCAC")).toThrow(
      new ROTP.Base32.Base32Error("Invalid Base32 Character - ' '"),
    );
  });

  it("raises on empty input instead of returning a fixed secret", () => {
    expect(() => ROTP.Base32.random(0)).toThrow(NoMethodError);
  });
});

describe("OTP", () => {
  it("generates the RFC 6238 Appendix B values", () => {
    const times = [59, 1111111109, 1111111111, 1234567890, 2000000000, 20000000000];
    const table: [string, number, string[]][] = [
      ["sha1", 20, ["94287082", "07081804", "14050471", "89005924", "69279037", "65353130"]],
      ["sha256", 32, ["46119246", "68084774", "67062674", "91819424", "90698825", "77737706"]],
      ["sha512", 64, ["90693936", "25091201", "99943326", "93441116", "38618901", "47863826"]],
    ];
    for (const [digest, length, codes] of table) {
      const key = new TextEncoder().encode("1234567890".repeat(7).slice(0, length));
      const totp = new ROTP.TOTP(ROTP.Base32.encode(key), { digits: 8, digest });
      expect(times.map((time) => totp.at(time))).toEqual(codes);
    }
  });

  it("generates the gem's codes for counters past 32 bits", () => {
    const hotp = new ROTP.HOTP(SECRET);
    expect(hotp.at(2 ** 32 - 1)).toBe("117190");
    expect(hotp.at(2 ** 32)).toBe("999456");
    expect(hotp.at(2 ** 40 + 1)).toBe("492986");
    expect(hotp.at(2 ** 53 - 1)).toBe("891307");
    expect(hotp.generateOtp(2n ** 64n - 1n)).toBe("094451");
    expect(hotp.generateOtp(2n ** 64n + 5n)).toBe("515804");
  });

  it("raises on a negative or NaN input", () => {
    const error = new ArgumentError("#int_to_bytestring requires a positive number");
    expect(() => new ROTP.HOTP(SECRET).at(-1)).toThrow(error);
    expect(() => new ROTP.HOTP(SECRET).at(NaN)).toThrow(error);
  });

  it("raises on a fractional counter", () => {
    expect(() => new ROTP.HOTP(SECRET).at(1.5)).toThrow(
      new NoMethodError("undefined method '&' for an instance of Float"),
    );
  });

  it("generates the gem's codes for 16 digits and more", () => {
    const at = (digits: number, count: number) => new ROTP.HOTP(SECRET, { digits }).at(count);
    expect(at(16, 1)).toBe("0000001094287082");
    expect(at(16, 3)).toBe("0000001726969429");
    expect(at(17, 3)).toBe("00000001726969429");
    expect(at(25, 3)).toBe("0000000000000001726969429");
  });

  it("raises on an unknown digest", () => {
    expect(() => new ROTP.TOTP(SECRET, { digest: "nope" }).at(1)).toThrow(RuntimeError);
  });

  it("refuses a code that is not a string", () => {
    const totp = new ROTP.TOTP(SECRET);
    for (const code of [null, undefined, 82630, ["082630"], {}]) {
      expect(() => totp.verify(code as string)).toThrow(
        new ArgumentError("`otp` should be a String"),
      );
    }
  });

  it("compares bytes, not characters", () => {
    const totp = new ROTP.TOTP(SECRET);
    const code = totp.at(59);
    expect(totp.verify(code, { at: 59 })).toBe(30);
    expect(totp.verify("", { at: 59 })).toBeNull();
    expect(totp.verify(`${code}0`, { at: 59 })).toBeNull();
    expect(totp.verify(` ${code}`, { at: 59 })).toBeNull();
    expect(totp.verify("é".repeat(3), { at: 59 })).toBeNull();
    expect(totp.verify("é".repeat(6), { at: 59 })).toBeNull();
    for (let i = 0; i < code.length; i++) {
      const wrong = code.slice(0, i) + ((Number(code[i]) + 1) % 10) + code.slice(i + 1);
      expect(totp.verify(wrong, { at: 59 })).toBeNull();
    }
  });
});

describe("HOTP#verify", () => {
  it("returns 0 for a match at counter 0, and null for no match", () => {
    const hotp = new ROTP.HOTP(SECRET);
    expect(hotp.verify("755224", 0)).toBe(0);
    expect(hotp.verify("000000", 0)).toBeNull();
  });
});

describe("TOTP#verify", () => {
  const totp = new ROTP.TOTP(SECRET);

  it("counts after: 0 and at: 0 as given", () => {
    expect(totp.verify(totp.at(0), { at: 0 })).toBe(0);
    expect(totp.verify(totp.at(0), { at: 0, after: 0 })).toBeNull();
    expect(totp.verify(totp.at(30), { at: 30, after: 0 })).toBe(30);
  });

  it("returns the last of several matching steps", () => {
    const always = new ROTP.TOTP(SECRET);
    always.generateOtp = () => "000000";
    expect(always.verify("000000", { at: 300, driftBehind: 60, driftAhead: 60 })).toBe(360);
  });

  it("takes a fractional number, a Time and a TimeWithZone", () => {
    const code = totp.at(1_111_111_111);
    expect(totp.at(1_111_111_111.9)).toBe(code);
    expect(totp.at(Time.at(1_111_111_111))).toBe(code);
    const zoned = Time.at(1_111_111_111).utc().inTimeZone("Tokyo") as TimeWithZone;
    expect(zoned).toBeInstanceOf(TimeWithZone);
    expect(totp.at(zoned)).toBe(code);
    expect(totp.verify(code, { at: zoned, after: zoned.minus(hours(1)) })).toBe(1_111_111_110);
    expect(totp.verify(code, { at: zoned, after: zoned })).toBeNull();
  });

  it("converts a Time to UTC, but leaves an instance of a subclass alone", () => {
    class SubTime extends Time {}
    const time = Time.at(59, { in: "+09:00" });
    expect(totp.at(time)).toBe("287082");
    expect(time.utcOffset).toBe(0);

    const sub = Object.setPrototypeOf(Time.at(59, { in: "+09:00" }), SubTime.prototype) as SubTime;
    expect(totp.at(sub)).toBe("287082");
    expect(sub.utcOffset).toBe(32400);
  });

  it("checks the current time when at is not given", () => {
    freeze(Time.at(1_111_111_111));
    expect(totp.verify("050471")).toBe(1_111_111_110);
  });
});

describe("OTP::URI", () => {
  it("raises for an HOTP without a counter", () => {
    const uri = new ROTP.OTP.URI(new ROTP.HOTP(SECRET), { accountName: "a" });
    expect(() => uri.toString()).toThrow(new RuntimeError(""));
  });

  it("keeps the counter 0, and drops a null provisioning param", () => {
    const hotp = new ROTP.HOTP("A", { provisioningParams: { image: null, x: "a b" } });
    expect(hotp.provisioningUri("a")).toBe("otpauth://hotp/a?secret=A&counter=0&x=a%20b");
  });
});

describe("ROTP", () => {
  it("has the gem's version", () => {
    expect(VERSION).toBe("6.4.0");
  });

  it("does not load the CLI from the package root", async () => {
    expect(Object.keys(await import("../lib/rotp.js"))).not.toContain("CLI");
    expect(ROTP).not.toHaveProperty("CLI");
  });
});

describe("bin/rotp", () => {
  const bin = fileURLToPath(new URL("../bin/rotp.js", import.meta.url));
  const rotp = async (...argv: string[]) =>
    (await promisify(execFile)(process.execPath, [bin, ...argv])).stdout;

  it("prints a counter-based code", async () => {
    expect(await rotp("--hmac", "--secret", SECRET, "--counter", "9")).toBe("520489\n");
  });

  it("prints the gem's help text", async () => {
    await expect((await rotp("--help")).replaceAll("\x1b", "\\e")).toMatchFileSnapshot(
      "./fixtures/help.txt",
    );
  });
});
