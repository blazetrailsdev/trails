import { describe, expect, it } from "vitest";
import { ROTP } from "../../lib/rotp.js";

describe("ROTP::OTP::URI", () => {
  it("meets basic functionality", () => {
    const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP");
    const uri = new ROTP.OTP.URI(otp, { accountName: "alice@google.com" });
    expect(uri.toString()).toBe("otpauth://totp/alice%40google.com?secret=JBSWY3DPEHPK3PXP");
  });

  it("includes issuer", () => {
    const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP", { issuer: "Example" });
    const uri = new ROTP.OTP.URI(otp, { accountName: "alice@google.com" });
    expect(uri.toString()).toBe(
      "otpauth://totp/Example:alice%40google.com?secret=JBSWY3DPEHPK3PXP&issuer=Example",
    );
  });

  it("encodes the account name", () => {
    const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP", { issuer: "Provider1" });
    const uri = new ROTP.OTP.URI(otp, { accountName: "Alice Smith" });
    expect(uri.toString()).toBe(
      "otpauth://totp/Provider1:Alice%20Smith?secret=JBSWY3DPEHPK3PXP&issuer=Provider1",
    );
  });

  it("encodes the issuer", () => {
    const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP", { issuer: "Big Corporation" });
    const uri = new ROTP.OTP.URI(otp, { accountName: " alice@bigco.com" });
    expect(uri.toString()).toBe(
      "otpauth://totp/Big%20Corporation:%20alice%40bigco.com?secret=JBSWY3DPEHPK3PXP&issuer=Big%20Corporation",
    );
  });

  it("includes non-default SHA256 algorithm", () => {
    const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP", { digest: "sha256" });
    const uri = new ROTP.OTP.URI(otp, { accountName: "alice@google.com" });
    expect(uri.toString()).toBe(
      "otpauth://totp/alice%40google.com?secret=JBSWY3DPEHPK3PXP&algorithm=SHA256",
    );
  });

  it("includes non-default SHA512 algorithm", () => {
    const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP", { digest: "sha512" });
    const uri = new ROTP.OTP.URI(otp, { accountName: "alice@google.com" });
    expect(uri.toString()).toBe(
      "otpauth://totp/alice%40google.com?secret=JBSWY3DPEHPK3PXP&algorithm=SHA512",
    );
  });

  it("includes an uppercase non-default digest", () => {
    const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP", { digest: "SHA256" });
    const uri = new ROTP.OTP.URI(otp, { accountName: "alice@google.com" });
    expect(uri.toString()).toBe(
      "otpauth://totp/alice%40google.com?secret=JBSWY3DPEHPK3PXP&algorithm=SHA256",
    );
  });

  it("includes non-default 8 digits", () => {
    const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP", { digits: 8 });
    const uri = new ROTP.OTP.URI(otp, { accountName: "alice@google.com" });
    expect(uri.toString()).toBe(
      "otpauth://totp/alice%40google.com?secret=JBSWY3DPEHPK3PXP&digits=8",
    );
  });

  it("includes non-default period for TOTP", () => {
    const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP", { interval: 35 });
    const uri = new ROTP.OTP.URI(otp, { accountName: "alice@google.com" });
    expect(uri.toString()).toBe(
      "otpauth://totp/alice%40google.com?secret=JBSWY3DPEHPK3PXP&period=35",
    );
  });

  it("includes non-default counter for HOTP", () => {
    const otp = new ROTP.HOTP("JBSWY3DPEHPK3PXP");
    const uri = new ROTP.OTP.URI(otp, { accountName: "alice@google.com", counter: 17 });
    expect(uri.toString()).toBe(
      "otpauth://hotp/alice%40google.com?secret=JBSWY3DPEHPK3PXP&counter=17",
    );
  });

  it("can include all parameters", () => {
    const otp = new ROTP.TOTP("HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ", {
      digest: "sha512",
      digits: 8,
      interval: 60,
      issuer: "ACME Co",
    });
    const uri = new ROTP.OTP.URI(otp, { accountName: "john.doe@email.com" });
    expect(uri.toString()).toBe(
      "otpauth://totp/ACME%20Co:john.doe%40email.com?secret=HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ&issuer=ACME%20Co&algorithm=SHA512&digits=8&period=60",
    );
  });

  it("strips leading and trailing whitespace from the issuer", () => {
    const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP", { issuer: "  Big Corporation  " });
    const uri = new ROTP.OTP.URI(otp, { accountName: " alice@bigco.com" });
    expect(uri.toString()).toBe(
      "otpauth://totp/Big%20Corporation:%20alice%40bigco.com?secret=JBSWY3DPEHPK3PXP&issuer=Big%20Corporation",
    );
  });

  it("strips trailing whitespace from the account name", () => {
    const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP");
    const uri = new ROTP.OTP.URI(otp, { accountName: "  alice@google.com  " });
    expect(uri.toString()).toBe("otpauth://totp/%20%20alice%40google.com?secret=JBSWY3DPEHPK3PXP");
  });

  it("replaces colons in the issuer with underscores", () => {
    const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP", { issuer: "Big:Corporation" });
    const uri = new ROTP.OTP.URI(otp, { accountName: "alice@bigco.com" });
    expect(uri.toString()).toBe(
      "otpauth://totp/Big_Corporation:alice%40bigco.com?secret=JBSWY3DPEHPK3PXP&issuer=Big_Corporation",
    );
  });

  it("replaces colons in the account name with underscores", () => {
    const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP");
    const uri = new ROTP.OTP.URI(otp, { accountName: "Alice:Smith" });
    expect(uri.toString()).toBe("otpauth://totp/Alice_Smith?secret=JBSWY3DPEHPK3PXP");
  });

  it("handles email account names with sub-addressing", () => {
    const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP");
    const uri = new ROTP.OTP.URI(otp, { accountName: "alice+1234@google.com" });
    expect(uri.toString()).toBe("otpauth://totp/alice%2B1234%40google.com?secret=JBSWY3DPEHPK3PXP");
  });

  describe("with skip_default_uri_params", () => {
    it("excludes default SHA1 algorithm", () => {
      const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP", { digest: "sha1", skipDefaultUriParams: true });
      const uri = new ROTP.OTP.URI(otp, { accountName: "alice@google.com" });
      expect(uri.toString()).toBe("otpauth://totp/alice%40google.com?secret=JBSWY3DPEHPK3PXP");
    });

    it("excludes default 6 digits", () => {
      const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP", { digits: 6, skipDefaultUriParams: true });
      const uri = new ROTP.OTP.URI(otp, { accountName: "alice@google.com" });
      expect(uri.toString()).toBe("otpauth://totp/alice%40google.com?secret=JBSWY3DPEHPK3PXP");
    });

    it("excludes default 30 second period", () => {
      const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP", { interval: 30, skipDefaultUriParams: true });
      const uri = new ROTP.OTP.URI(otp, { accountName: "alice@google.com" });
      expect(uri.toString()).toBe("otpauth://totp/alice%40google.com?secret=JBSWY3DPEHPK3PXP");
    });

    it("includes all parameters when skip_default_uri_params is false", () => {
      const otp = new ROTP.TOTP("JBSWY3DPEHPK3PXP", {
        digest: "sha1",
        digits: 6,
        interval: 30,
        issuer: "ACME Co",
        skipDefaultUriParams: false,
      });
      const uri = new ROTP.OTP.URI(otp, { accountName: "alice@google.com" });
      expect(uri.toString()).toBe(
        "otpauth://totp/ACME%20Co:alice%40google.com?secret=JBSWY3DPEHPK3PXP&issuer=ACME%20Co&algorithm=SHA1&digits=6&period=30",
      );
    });
  });
});
