import { describe, expect, it } from "vitest";
import { Devise } from "../lib/webauthn.js";

describe("Devise::Webauthn", () => {
  it("has a version number", () => {
    expect(Devise.Webauthn.VERSION).not.toBeUndefined();
  });
});
