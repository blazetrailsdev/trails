import { generateKeyPairSync, sign, verify } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { installCrypto } from "@blazetrails/browser-runtime/crypto.ts";
import { ed25519PublicKey, verifyEd25519 } from "@blazetrails/browser-runtime/ed25519.ts";
import { cryptoAdapterConfig } from "@blazetrails/ruby-compat/crypto-adapter";
import { RelyingParty, SignatureVerificationError } from "@blazetrails/webauthn";
import { FakeClient } from "@blazetrails/webauthn/fake-client.js";

const ORIGIN = "http://localhost:5173";

describe("WebAuthn under the browser's crypto adapter", () => {
  const before = cryptoAdapterConfig.adapter;
  beforeAll(installCrypto);
  afterAll(() => {
    cryptoAdapterConfig.adapter = before;
  });

  const onDevice = <T>(run: () => T): T => {
    cryptoAdapterConfig.adapter = before;
    try {
      return run();
    } finally {
      cryptoAdapterConfig.adapter = "browser";
    }
  };

  it.each([
    ["ES256", "ES256"],
    ["RS256", "RS256"],
    ["Ed25519", "EdDSA"],
  ])("registers a credential and signs in with it, for %s", async (_name, algorithm) => {
    const relyingParty = new RelyingParty({
      allowedOrigins: [ORIGIN],
      name: "Playground",
      algorithms: [algorithm],
    });
    const device = new FakeClient(ORIGIN);

    const creation = relyingParty.optionsForRegistration({
      user: { id: "dXNlcg", name: "ada@example.com" },
    });
    const registered = relyingParty.verifyRegistration(
      onDevice(() =>
        device.create({ challenge: creation.challenge(), credentialAlgorithm: algorithm }),
      ),
      creation.challenge(),
    );
    const stored = { publicKey: registered.publicKey()!, signCount: registered.signCount()! };

    const request = relyingParty.optionsForAuthentication({ allow: [registered.id] });
    const assertion = onDevice(() => device.get({ challenge: request.challenge() }));
    const signIn = (response: typeof assertion) =>
      relyingParty.verifyAuthentication(response, request.challenge(), undefined, () => stored);

    const [credential] = await signIn(assertion);
    expect(credential.id).toBe(registered.id);
    expect(credential.signCount()).toBe(stored.signCount + 1);

    const signature = Buffer.from(assertion.response.signature, "base64url");
    signature[signature.length - 1] ^= 1;
    const forged = {
      ...assertion,
      response: { ...assertion.response, signature: signature.toString("base64url") },
    };
    await expect(signIn(forged)).rejects.toThrow(SignatureVerificationError);
  });
});

describe("verifyEd25519", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const der = publicKey.export({ type: "spki", format: "der" });
  const key = ed25519PublicKey(der)!;
  const agree = (data: Uint8Array, signature: Uint8Array) => {
    const answer = verifyEd25519(key, data, signature);
    expect(answer).toBe(verify(null, data, publicKey, signature));
    return answer;
  };

  it("answers what Node answers, for a good signature and for each byte changed", () => {
    const data = new TextEncoder().encode("challenge");
    const signature = sign(null, data, privateKey);
    expect(agree(data, signature)).toBe(true);
    expect(agree(new Uint8Array(), sign(null, new Uint8Array(), privateKey))).toBe(true);
    expect(agree(data.slice(1), signature)).toBe(false);
    for (let i = 0; i < signature.length; i++) {
      const changed = Uint8Array.from(signature);
      changed[i] ^= 1;
      expect(agree(data, changed)).toBe(false);
    }
  });

  it("refuses a signature whose scalar is not reduced, and one of another length", () => {
    const data = new TextEncoder().encode("challenge");
    const signature = Uint8Array.from(sign(null, data, privateKey));
    const order = 2n ** 252n + 27742317777372353535851937790883648493n;
    let scalar = order;
    for (let i = 0; i < 32; i++) scalar += BigInt(signature[32 + i]) << BigInt(8 * i);
    for (let i = 0; i < 32; i++) signature[32 + i] = Number((scalar >> BigInt(8 * i)) & 255n);
    expect(agree(data, signature)).toBe(false);
    expect(agree(data, signature.subarray(0, 63))).toBe(false);
  });

  it("reads no key that is not Ed25519", () => {
    const ec = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).publicKey;
    const x25519 = generateKeyPairSync("x25519").publicKey;
    for (const other of [ec, x25519])
      expect(ed25519PublicKey(other.export({ type: "spki", format: "der" }))).toBeNull();
  });
});
