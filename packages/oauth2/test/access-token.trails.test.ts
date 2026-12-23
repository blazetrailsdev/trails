import { describe, expect, it } from "vitest";
import { OAuth2 } from "../lib/oauth2.js";

describe("OAuth2::AccessToken expiresAt", () => {
  const expiresAt = (value: unknown) =>
    new OAuth2.AccessToken(new OAuth2.Client("abc", "def"), "tok", { expiresAt: value }).expiresAt;

  it("reads an ISO 8601 time", () => {
    expect(expiresAt("2024-12-01T00:00:00Z")).toBe(1733011200);
    expect(expiresAt("2024-12-01T02:00:00+02:00")).toBe(1733011200);
  });

  it("reads the leading integer of a time that is out of range", () => {
    expect(expiresAt("2024-13-01T00:00:00Z")).toBe(2024);
  });
});
