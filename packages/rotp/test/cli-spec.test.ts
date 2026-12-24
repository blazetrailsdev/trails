import { Time } from "@blazetrails/date";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLI } from "../lib/cli.js";
import { freeze } from "./spec-helper.js";

describe("ROTP::CLI", () => {
  const output = (argv: string[]) => new CLI("executable", argv).output();
  const now = Time.utc(2012, 1, 1);

  beforeEach(() => {
    freeze(now);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("generating a TOTP", () => {
    const argv = ["--secret", "JBSWY3DPEHPK3PXP"];

    it("prints the corresponding token", async () => {
      expect(await output(argv)).toBe("068212");
    });
  });

  describe("generating a TOTP with sha256 digest", () => {
    const argv = ["--secret", "JBSWY3DPEHPK3PXP", "--digest", "sha256"];

    it("prints the corresponding token", async () => {
      expect(await output(argv)).toBe("544902");
    });
  });

  describe("generating a TOTP with no secret", () => {
    const argv = ["--time", "--secret"];

    it("prints the corresponding token", async () => {
      expect(await output(argv)).toMatch("You must also specify a --secret");
    });
  });

  describe("generating a TOTP with bad base32 secret", () => {
    const argv = ["--time", "--secret", "1".repeat(32)];

    it("prints the corresponding token", async () => {
      expect(await output(argv)).toMatch("Secret must be in RFC4648 Base32 format");
    });
  });

  describe("trying to generate an unsupport type", () => {
    const argv = ["--notreal", "--secret", "a".repeat(32)];

    it("prints the corresponding token", async () => {
      expect(await output(argv)).toMatch("invalid option: --notreal");
    });
  });

  describe("generating a HOTP", () => {
    const argv = ["--hmac", "--secret", "a".repeat(32), "--counter", "1234"];

    it("prints the corresponding token", async () => {
      expect(await output(argv)).toBe("161024");
    });
  });

  describe("generating a HOTP", () => {
    const argv = ["--hmac", "--secret", "a".repeat(32), "--counter", "1234", "--digest", "sha256"];

    it("prints the corresponding token", async () => {
      expect(await output(argv)).toBe("325941");
    });
  });
});
