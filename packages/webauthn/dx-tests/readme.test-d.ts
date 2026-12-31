import {
  configure,
  Credential,
  generateUserId,
  RelyingParty,
  type PublicKeyCredentialWithAssertion,
} from "@blazetrails/webauthn";
import { FakeClient } from "@blazetrails/webauthn/fake-client";
import { U2fMigrator } from "@blazetrails/webauthn/u2f-migrator";
import { describe, expectTypeOf, it } from "vitest";

const params = () => new FakeClient("https://auth.example.com").create();

describe("webauthn", () => {
  it("is configured with a block", () => {
    configure((config) => {
      config.allowedOrigins = ["https://auth.example.com"];
      config.rpName = "Example Inc.";
    });
  });

  it("registers a credential", () => {
    const options = Credential.optionsForCreate({ user: { id: generateUserId(), name: "ana" } });
    expectTypeOf(options.challenge()).toEqualTypeOf<string>();
    const credential = Credential.fromCreate(params());
    expectTypeOf(credential.verify(options.challenge())).toEqualTypeOf<true>();
    expectTypeOf(credential.publicKey()).toEqualTypeOf<string | null>();
    // @ts-expect-error Ruby raises ArgumentError: missing keyword: :user
    Credential.optionsForCreate({});
  });

  it("signs in with an async block that loads the stored credential", () => {
    const stored = { id: 1, publicKey: "", signCount: 0 };
    const verify = () =>
      new RelyingParty().verifyAuthentication(
        new FakeClient().get(),
        "challenge",
        undefined,
        async (credential) => {
          expectTypeOf(credential.id).toEqualTypeOf<string>();
          return stored;
        },
      );
    expectTypeOf(verify).returns.resolves.toEqualTypeOf<
      [PublicKeyCredentialWithAssertion, typeof stored]
    >();
  });

  it("requires the stored public key and sign count", () => {
    const credential = Credential.fromGet(new FakeClient().get());
    // @ts-expect-error Ruby raises ArgumentError: missing keywords: :public_key, :sign_count
    credential.verify("challenge", {});
    expectTypeOf(U2fMigrator).toBeConstructibleWith({
      appId: "",
      certificate: "",
      keyHandle: "",
      publicKey: "",
      counter: 0,
    });
  });
});
