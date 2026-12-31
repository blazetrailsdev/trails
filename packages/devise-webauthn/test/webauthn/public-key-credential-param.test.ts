import { describe, expect, it } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { Devise } from "../../lib/webauthn.js";

const PublicKeyCredentialParam = Devise.Webauthn.PublicKeyCredentialParam!;

describe("Devise::Webauthn::PublicKeyCredentialParam", () => {
  const credential = { type: "public-key", response: { clientDataJSON: "abc" } };

  it("parses a JSON string", () => {
    expect(PublicKeyCredentialParam.parse(JSON.stringify(credential))).toEqual(credential);
  });

  it("accepts controller params", () => {
    expect(PublicKeyCredentialParam.parse(new ActionController.Parameters(credential))).toEqual(
      credential,
    );
  });

  it("returns nil for invalid JSON", () => {
    expect(PublicKeyCredentialParam.parse("not json")).toBeNull();
  });

  it("returns nil for JSON that is not an object", () => {
    expect(PublicKeyCredentialParam.parse("[]")).toBeNull();
  });

  it("returns nil for a credential without a response", () => {
    expect(PublicKeyCredentialParam.parse(JSON.stringify({ type: "public-key" }))).toBeNull();
  });

  it("returns nil when the param is missing", () => {
    expect(PublicKeyCredentialParam.parse(null)).toBeNull();
  });
});
