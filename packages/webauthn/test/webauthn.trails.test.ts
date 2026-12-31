import { readFileSync } from "node:fs";
import { Socket } from "node:net";
import { join } from "node:path";
import { CBOR } from "@blazetrails/cbor";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { IOError } from "@blazetrails/ruby-compat/io-error";
import { STRING_METHOD_TABLE } from "@blazetrails/ruby-compat";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { VerifyKeyError } from "@blazetrails/tpm-key-attestation/openssl/signature-algorithm";
import { verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import { describe, expect, it, vi } from "vitest";
import { Packed } from "../lib/attestation-statement/packed.js";
import { FakeAuthenticator } from "../lib/fake-authenticator.js";
import { FakeClient } from "../lib/fake-client.js";
import * as webauthn from "../lib/index.js";
import {
  AttestationStatement,
  AttestationStatementVerificationError,
  AuthenticatorAttestationResponse,
  AuthenticatorData,
  AuthenticatorDataVerificationError,
  ChallengeVerificationError,
  configuration,
  COSE,
  Encoder,
  Encoders,
  generateUserHandle,
  generateUserId,
  OriginVerificationError,
  PublicKey,
  RelyingParty,
  RootCertificateFinderNotSupportedError,
  SignatureVerificationError,
  SignCountVerificationError,
  TopOriginVerificationError,
  TypeVerificationError,
} from "../lib/index.js";
import { JSONSerializer } from "../lib/json-serializer.js";
import { U2fMigrator } from "../lib/u2f-migrator.js";
import { createEcKey, createRootCertificate, finderFor, issueCertificate } from "./spec-helper.js";
import { seeds } from "./support/seeds.js";

const ORIGIN = "https://auth.example.com";
const { Base64UrlEncoder } = Encoders;

type Extension = InstanceType<typeof OpenSSL.X509.Extension>;
type CoseKey = ConstructorParameters<typeof PublicKey>[0]["coseKey"];

const relyingPartyFor = (options: ConstructorParameters<typeof RelyingParty>[0] = {}) =>
  new RelyingParty({ allowedOrigins: [ORIGIN], ...options });

function register(relyingParty: RelyingParty, client = new FakeClient(ORIGIN)) {
  const challenge = Base64UrlEncoder.encode(SecureRandom.randomBytes(32));
  const raw = client.create({ challenge });
  return { client, challenge, raw, credential: relyingParty.verifyRegistration(raw, challenge) };
}

describe("a ceremony made by the Ruby gem", () => {
  const fixture = JSON.parse(
    readFileSync(join(import.meta.dirname, "fixtures/ruby-written/ceremonies.json"), "utf8"),
  );

  it.each(["ES256", "RS256", "EdDSA"])("verifies for %s", async (algorithm) => {
    const ceremony = fixture.ceremonies[algorithm];
    const relyingParty = relyingPartyFor({ algorithms: [algorithm] });

    const registered = relyingParty.verifyRegistration(
      ceremony.registration,
      ceremony.registration_challenge,
    );
    expect(registered.id).toBe(ceremony.id);
    expect(registered.publicKey()).toBe(ceremony.public_key);

    const stored = { publicKey: ceremony.public_key, signCount: 0 };
    const signedIn = await relyingParty.verifyAuthentication(
      ceremony.sign_in,
      ceremony.sign_in_challenge,
      stored,
    );
    expect(signedIn.signCount()).toBe(7);

    await expect(
      relyingParty.verifyAuthentication(ceremony.sign_in, ceremony.registration_challenge, stored),
    ).rejects.toThrow(ChallengeVerificationError);
  });
});

describe("a cross-check with @simplewebauthn/server", () => {
  it("accepts what the fake client makes, as this package does", async () => {
    const relyingParty = relyingPartyFor();
    const { client, challenge, raw, credential } = register(relyingParty);
    const expected = {
      expectedOrigin: ORIGIN,
      expectedRPID: "auth.example.com",
      requireUserVerification: false,
    };

    const registration = await verifyRegistrationResponse({
      ...expected,
      response: raw as never,
      expectedChallenge: challenge,
    });
    expect(registration.verified).toBe(true);
    const publicKey = registration.registrationInfo!.credential.publicKey;
    expect(Base64UrlEncoder.encode(publicKey)).toBe(credential.publicKey());

    const signInChallenge = Base64UrlEncoder.encode(SecureRandom.randomBytes(32));
    const signIn = client.get({ challenge: signInChallenge, signCount: 1 });
    const authentication = await verifyAuthenticationResponse({
      ...expected,
      response: signIn as never,
      expectedChallenge: signInChallenge,
      credential: { id: credential.id, publicKey, counter: 0 },
    });
    expect(authentication.verified).toBe(true);

    await relyingParty.verifyAuthentication(signIn, signInChallenge, {
      publicKey: credential.publicKey(),
      signCount: 0,
    });
  });
});

describe("PublicKey#verify", () => {
  const DATA = "data";
  const ecdsa = (curve: string, hash: string) => () => {
    const key = OpenSSL.PKey.EC.generate(curve);
    return {
      coseKey: COSE.Key.EC2.fromPkey(key.publicKey!) as CoseKey,
      sign: (data: string) => key.sign(hash, data),
    };
  };
  const rsa = (sign: (key: InstanceType<typeof OpenSSL.PKey.RSA>, data: string) => Uint8Array) => {
    return () => {
      const key = new OpenSSL.PKey.RSA(2048);
      return {
        coseKey: COSE.Key.RSA.fromPkey(key) as CoseKey,
        sign: (data: string) => sign(key, data),
      };
    };
  };
  const rs = (hash: string) => rsa((key, data) => key.sign(hash, data));
  const ps = (hash: string) =>
    rsa((key, data) => key.signPss(hash, data, { saltLength: "digest", mgf1Hash: hash }));
  const eddsa = () => {
    const key = OpenSSL.PKey.generateKey("ED25519");
    return {
      coseKey: COSE.Key.OKP.fromPkey(key) as CoseKey,
      sign: (data: string) => key.sign(null, data),
    };
  };

  const ALGORITHMS = {
    ES256: ecdsa("prime256v1", "SHA256"),
    ES384: ecdsa("secp384r1", "SHA384"),
    ES512: ecdsa("secp521r1", "SHA512"),
    ES256K: ecdsa("secp256k1", "SHA256"),
    PS256: ps("SHA256"),
    PS384: ps("SHA384"),
    PS512: ps("SHA512"),
    RS256: rs("SHA256"),
    RS384: rs("SHA384"),
    RS512: rs("SHA512"),
    RS1: rs("SHA1"),
    EdDSA: eddsa,
  };

  const signer = (name: keyof typeof ALGORITHMS, alg: string = name) => {
    const { coseKey, sign } = ALGORITHMS[name]();
    coseKey.alg = COSE.Algorithm.byName(alg)!.id;
    return { publicKey: PublicKey.deserialize(coseKey.serialize()), sign };
  };

  it.each(Object.keys(ALGORITHMS) as (keyof typeof ALGORITHMS)[])(
    "accepts a good %s signature and refuses a wrong one",
    (name) => {
      const { publicKey, sign } = signer(name);
      expect(publicKey.verify(sign(DATA), DATA)).toBe(true);
      expect(publicKey.verify(sign("other data"), DATA)).toBe(false);
      expect(publicKey.verify(signer(name).sign(DATA), DATA)).toBe(false);
    },
  );

  it("refuses a P-384 key for ES256", () => {
    const key = OpenSSL.PKey.EC.generate("secp384r1");
    const coseKey = COSE.Key.EC2.fromPkey(key.publicKey!);
    coseKey.alg = COSE.Algorithm.byName("ES256")!.id;
    const signature = key.sign("SHA256", DATA);

    expect(key.verify("SHA256", signature, DATA)).toBe(true);
    expect(() => PublicKey.deserialize(coseKey.serialize()).verify(signature, DATA)).toThrow(
      VerifyKeyError,
    );
  });

  it("raises for a malformed ECDSA signature, and answers false for the others", () => {
    const malformed = new TextEncoder().encode("malformed");
    expect(() => signer("ES256").publicKey.verify(malformed, DATA)).toThrow(OpenSSL.PKey.PKeyError);
    for (const name of ["RS256", "PS256", "EdDSA"] as const) {
      expect(signer(name).publicKey.verify(malformed, DATA)).toBe(false);
    }
  });
});

describe("a sign-in", () => {
  const setup = (signCount: number | false = 0) => {
    const relyingParty = relyingPartyFor();
    const { client, credential } = register(relyingParty);
    const challenge = Base64UrlEncoder.encode(SecureRandom.randomBytes(32));
    const raw = client.get({ challenge, signCount });
    const verify = (stored: { publicKey?: string | null; signCount: number | bigint }) =>
      relyingParty.verifyAuthentication(raw, challenge, {
        publicKey: credential.publicKey(),
        ...stored,
      });
    return { relyingParty, verify };
  };

  it("checks the signature before the sign count", async () => {
    const { relyingParty, verify } = setup(5);
    const publicKey = register(relyingParty).credential.publicKey();
    await expect(verify({ publicKey, signCount: 9 })).rejects.toThrow(SignatureVerificationError);
    await expect(verify({ signCount: 9 })).rejects.toThrow(SignCountVerificationError);
  });

  it("treats a stored 0n as a stored 0", async () => {
    await expect(setup(0).verify({ signCount: 0n })).resolves.toBeTruthy();
    await expect(setup(0).verify({ signCount: 0 })).resolves.toBeTruthy();
    await expect(setup(6).verify({ signCount: 5n })).resolves.toBeTruthy();
    await expect(setup(5).verify({ signCount: 5n })).rejects.toThrow(SignCountVerificationError);
  });
});

describe("a registration", () => {
  const challenge = Base64UrlEncoder.encode(SecureRandom.randomBytes(32));

  it("is refused by another relying party", () => {
    const raw = new FakeClient(ORIGIN).create({ challenge });
    const other = relyingPartyFor({ allowedOrigins: ["https://other.example.com"] });
    expect(() => other.verifyRegistration(raw, challenge)).toThrow(OriginVerificationError);
  });

  it("raises for the first fault in the gem's order", () => {
    const client = new FakeClient("https://evil.example.com", {
      crossOrigin: true,
      topOrigin: "https://evil.example.com",
    });
    const raw = client.create({ challenge, rpId: "evil.example.com", userPresent: false });
    const wrongType = client.get({ challenge });
    const verify = (
      options: ConstructorParameters<typeof RelyingParty>[0],
      clientDataJSON = raw.response.clientDataJSON,
      givenChallenge = challenge,
    ) => {
      const response = { ...raw.response, clientDataJSON };
      relyingPartyFor({ verifyCrossOrigin: true, ...options }).verifyRegistration(
        { ...raw, response },
        givenChallenge,
      );
    };
    const otherChallenge = Base64UrlEncoder.encode("other");

    expect(() => verify({}, wrongType.response.clientDataJSON, otherChallenge)).toThrow(
      TypeVerificationError,
    );
    expect(() => verify({}, undefined, otherChallenge)).toThrow(ChallengeVerificationError);
    expect(() => verify({})).toThrow(OriginVerificationError);
    const allowedOrigins = ["https://evil.example.com"];
    expect(() => verify({ allowedOrigins })).toThrow(TopOriginVerificationError);
  });

  it("never matches an origin as a substring", () => {
    const raw = new FakeClient("https://example.com").create({ challenge });
    const response = new AuthenticatorAttestationResponse({
      attestationObject: Base64UrlEncoder.decode(raw.response.attestationObject),
      clientDataJson: Base64UrlEncoder.decode(raw.response.clientDataJSON),
      relyingParty: relyingPartyFor({ allowedOrigins: ["https://example.com.evil.example"] }),
    });
    expect(response.isValid(Base64UrlEncoder.decode(challenge))).toBe(false);
  });

  it("keeps the public key as the bytes it was sent in", () => {
    const key = createEcKey();
    const point = key.publicKey!.toBn().toS(2);
    const unordered = new Map<number, unknown>([
      [-3, point.slice(33)],
      [-2, point.slice(1, 33)],
      [-1, 1],
      [3, -7],
      [1, 2],
    ]);
    const publicKey = CBOR.encode(unordered);
    const data = AuthenticatorData.AttestedCredentialData.deserialize(
      concat(new Uint8Array(16), Uint8Array.of(0, 2, 1, 2), publicKey),
    );
    expect(data.credential()!.publicKey).toEqual(publicKey);
  });

  it("refuses a none statement that is not empty, unless statements are not verified", () => {
    const raw = new FakeClient(ORIGIN).create({ challenge });
    const attestationObject = CBOR.decode(
      Base64UrlEncoder.decode(raw.response.attestationObject),
    ) as { attStmt: object };
    attestationObject.attStmt = { sig: "a" };
    const response = {
      ...raw.response,
      attestationObject: Base64UrlEncoder.encode(CBOR.encode(attestationObject)),
    };
    const verify = (verifyAttestationStatement: boolean) =>
      relyingPartyFor({ verifyAttestationStatement }).verifyRegistration(
        { ...raw, response },
        challenge,
      );
    expect(() => verify(true)).toThrow(AttestationStatementVerificationError);
    expect(verify(false)).toBeTruthy();
  });

  it("is refused when the authenticator data is cut short or too long", () => {
    const raw = new FakeClient(ORIGIN).create({ challenge });
    const verify = (change: (authData: Uint8Array) => Uint8Array) => {
      const attestationObject = CBOR.decode(
        Base64UrlEncoder.decode(raw.response.attestationObject),
      ) as { authData: Uint8Array };
      attestationObject.authData = change(attestationObject.authData);
      const response = {
        ...raw.response,
        attestationObject: Base64UrlEncoder.encode(CBOR.encode(attestationObject)),
      };
      return () => relyingPartyFor().verifyRegistration({ ...raw, response }, challenge);
    };
    expect(verify((authData) => authData)()).toBeTruthy();
    for (const length of [0, 32, 36]) {
      expect(verify((authData) => authData.slice(0, length))).toThrow(
        AuthenticatorDataVerificationError,
      );
    }
    expect(verify((authData) => authData.slice(0, 20))).toThrow(IOError);
    expect(verify((authData) => authData.slice(0, 54))).toThrow(AuthenticatorDataVerificationError);
    expect(verify((authData) => authData.slice(0, 60))).toThrow(IOError);
    expect(verify((authData) => concat(authData, Uint8Array.of(0)))).toThrow(
      AuthenticatorDataVerificationError,
    );
  });
});

describe("attestation roots", () => {
  const clientDataHash = OpenSSL.Digest.digest("SHA256", "{}");
  const authenticatorData = AuthenticatorData.deserialize(
    new FakeAuthenticator.AuthenticatorData({
      rpIdHash: OpenSSL.Digest.digest("SHA256", "RP"),
    }).serialize(),
  );
  const chain = () => {
    const rootKey = createEcKey();
    const root = createRootCertificate(rootKey);
    const key = createEcKey();
    const certificate = issueCertificate(root, rootKey, key, {
      version: 2,
      name: "/C=UY/O=ACME/OU=Authenticator Attestation/CN=CN",
      extensions: [
        new OpenSSL.X509.ExtensionFactory().createExtension("basicConstraints", "CA:FALSE", true),
      ],
    });
    const sig = key.sign("SHA256", concat(authenticatorData.data(), clientDataHash));
    return { root, statement: { alg: -7, sig, x5c: [certificate.toDer()] } };
  };
  const isValid = (statement: object, relyingParty: RelyingParty) =>
    new Packed(statement, relyingParty).isValid(authenticatorData, clientDataHash);

  it("belong to one relying party, and an unknown CA is refused", () => {
    const [ours, theirs] = [chain(), chain()];
    const finders = (root: typeof ours.root) =>
      relyingPartyFor({ attestationRootCertificatesFinders: finderFor(root) });
    const [ourRp, theirRp, rootless] = [
      finders(ours.root),
      finders(theirs.root),
      relyingPartyFor(),
    ];

    expect(isValid(ours.statement, ourRp)).toBeTruthy();
    expect(isValid(theirs.statement, theirRp)).toBeTruthy();
    expect(isValid(ours.statement, theirRp)).toBe(false);
    expect(isValid(theirs.statement, ourRp)).toBe(false);
    expect(isValid(ours.statement, rootless)).toBe(false);
  });
});

describe("a packed statement with a certificate", () => {
  const { X509, ASN1 } = OpenSSL;
  const factory = new X509.ExtensionFactory();
  const setup = ({
    unreadableKey = false,
    basicConstraints = factory.createExtension("basicConstraints", "CA:FALSE", true),
    extensions = [] as Extension[],
  } = {}) => {
    const rootKey = createEcKey();
    const root = createRootCertificate(rootKey);
    const key = createEcKey();
    const leaf = issueCertificate(root, rootKey, key, {
      name: "/C=UY/O=ACME/OU=Authenticator Attestation/CN=CN",
      extensions: [basicConstraints, ...extensions],
    });
    if (unreadableKey) {
      const dsa = new ASN1.Sequence([
        new ASN1.Sequence([new ASN1.ObjectId("1.2.840.10040.4.1")]),
        new ASN1.BitString(Uint8Array.of(2, 1, 5)),
      ]);
      leaf.publicKey = { publicToDer: () => dsa.toDer() } as never;
      leaf.sign(rootKey, "SHA256");
    }
    const credentialKey = createEcKey();
    const authenticatorData = AuthenticatorData.deserialize(
      new FakeAuthenticator.AuthenticatorData({
        rpIdHash: OpenSSL.Digest.SHA256.digest("RP"),
        credential: { id: SecureRandom.randomBytes(16), publicKey: credentialKey.publicKey! },
      }).serialize(),
    );
    const clientDataHash = OpenSSL.Digest.SHA256.digest("{}");
    const verify = (signingKey: ReturnType<typeof createEcKey>) =>
      new Packed(
        {
          alg: -7,
          sig: signingKey.sign("SHA256", concat(authenticatorData.data(), clientDataHash)),
          x5c: [leaf.toDer()],
        },
        relyingPartyFor({ attestationRootCertificatesFinders: finderFor(root) }),
      ).isValid(authenticatorData, clientDataHash);
    return { key, credentialKey, verify };
  };

  it("never falls back to the credential key when the certificate's key cannot be read", () => {
    const { credentialKey, verify } = setup({ unreadableKey: true });
    expect(() => verify(credentialKey)).toThrow(X509.CertificateError);
  });

  it.each([
    [[0x30, 0], true] as const,
    ...[[4, 0], [0x31, 0], [], [0x30, 4, 1, 2, 0, 0xff]].map((bytes) => [bytes, false] as const),
  ])("with basicConstraints %j is valid: %s", (bytes, valid) => {
    const { key, verify } = setup({
      basicConstraints: new X509.Extension("basicConstraints", Uint8Array.from(bytes), true),
    });
    expect(Boolean(verify(key))).toBe(valid);
  });

  it("makes no network request, even when the certificate names a CRL", async () => {
    const connect = vi.spyOn(Socket.prototype, "connect").mockImplementation(() => {
      throw new IOError("no network in this test");
    });
    try {
      const uri = new TextEncoder().encode("http://127.0.0.1/root.crl");
      const wrap = (tag: number, bytes: Uint8Array) =>
        concat(Uint8Array.of(tag, bytes.length), bytes);
      const points = [0x86, 0xa0, 0xa0, 0x30, 0x30].reduce<Uint8Array>(
        (der, tag) => wrap(tag, der),
        uri,
      );
      const { key, verify } = setup({
        extensions: [new X509.Extension("crlDistributionPoints", points)],
      });

      expect(verify(key)).toBeTruthy();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(connect).not.toHaveBeenCalled();

      await expect(fetch("http://127.0.0.1/root.crl")).rejects.toThrow();
      expect(connect).toHaveBeenCalled();
    } finally {
      connect.mockRestore();
    }
  });
});

describe("the top origin check", () => {
  const respond = (fields: Record<string, unknown>, verifyCrossOrigin = true) => {
    const relyingParty = relyingPartyFor({
      verifyCrossOrigin,
      allowedTopOrigins: ["https://top.example.com"],
    });
    const challenge = SecureRandom.randomBytes(32);
    const raw = new FakeClient(ORIGIN, { encoding: false }).create({ challenge });
    const clientData = JSON.parse(new TextDecoder().decode(raw.response.clientDataJSON as never));
    return new AuthenticatorAttestationResponse({
      attestationObject: raw.response.attestationObject as never,
      clientDataJson: new TextEncoder().encode(JSON.stringify({ ...clientData, ...fields })),
      relyingParty,
    }).verify(challenge);
  };

  it.each(["", 0, true])("runs for crossOrigin %j, which is true in Ruby", (crossOrigin) => {
    expect(() => respond({ crossOrigin })).toThrow(TopOriginVerificationError);
    expect(respond({ crossOrigin, topOrigin: "https://top.example.com" })).toBe(true);
    expect(respond({ crossOrigin }, false)).toBe(true);
  });

  it.each([false, null])("does not run for topOrigin %j, which is false in Ruby", (topOrigin) => {
    expect(respond({ crossOrigin: false, topOrigin })).toBe(true);
  });
});

describe("RelyingParty#attestation_root_certificates_finders=", () => {
  it.each([null, 5, "finder", {}, [null]])("refuses %j", (finders) => {
    expect(() => relyingPartyFor({ attestationRootCertificatesFinders: finders as never })).toThrow(
      RootCertificateFinderNotSupportedError,
    );
  });
});

describe("options given as a Map", () => {
  it("keep every pair", () => {
    const options = relyingPartyFor({ name: "RP" }).optionsForRegistration({
      user: new Map([
        ["id", "1"],
        ["name", "ann"],
      ]),
      rp: new Map([[Symbol.for("id"), "example.com"]]),
      extensions: new Map<unknown, unknown>([
        ["a_b", new Map([["c_d", 1]])],
        [Symbol.for("e_f"), 2],
      ]),
    });

    expect(options.asJson()).toMatchObject({
      user: { id: "1", name: "ann", displayName: "ann" },
      rp: { id: "example.com", name: "RP" },
      extensions: { aB: { cD: 1 }, eF: 2 },
    });
  });
});

describe("class names", () => {
  it("are the gem's", () => {
    expect(
      [FakeAuthenticator, FakeAuthenticator.AttestationObject, FakeAuthenticator.AuthenticatorData]
        .concat([FakeClient, U2fMigrator] as never[])
        .map((klass) => rbObjClassname(Object.create(klass.prototype))),
    ).toEqual([
      "WebAuthn::FakeAuthenticator",
      "WebAuthn::FakeAuthenticator::AttestationObject",
      "WebAuthn::FakeAuthenticator::AuthenticatorData",
      "WebAuthn::FakeClient",
      "WebAuthn::U2fMigrator",
    ]);
  });
});

describe("what is not ported", () => {
  it("raises FormatNotSupportedError for android-safetynet and an unknown format", () => {
    for (const format of ["android-safetynet", "unknown"]) {
      expect(() => AttestationStatement.from(format, {})).toThrow(
        new AttestationStatement.FormatNotSupportedError(
          `Unsupported attestation format '${format}'`,
        ),
      );
    }
  });

  it("raises UnknownKeyType for a symmetric key, as for an unknown one", () => {
    for (const kty of [4, 99]) {
      const data = CBOR.encode(new Map([[1, kty]]));
      expect(() => COSE.Key.deserialize(data)).toThrow(COSE.UnknownKeyType);
    }
  });
});

describe("the entry points", () => {
  it("keeps the fakes and the migrator out of the main entry", () => {
    expect(Object.keys(webauthn)).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/^(Fake|U2f)/)]),
    );
  });

  it("sends as_json to a String that answers it, and drops an attribute it answers nil for", () => {
    const asJson = vi.fn(({ string }: { string: string }) =>
      string === "id" ? null : `${string}!`,
    );
    STRING_METHOD_TABLE.asJson = asJson as never;
    try {
      const host = Object.assign(Object.create(JSONSerializer), {
        attributes: () => ["type", "id"],
        type: "public-key",
        id: "id",
      }) as { asJson(): unknown };
      expect(host.asJson()).toEqual({ type: "public-key!" });
      expect(asJson).toHaveBeenCalledTimes(2);
    } finally {
      delete STRING_METHOD_TABLE.asJson;
    }
  });

  it("raises ArgumentError for bad base64, as the gem's encoder does", () => {
    for (const encoding of ["base64url", "base64"] as const) {
      expect(() => new Encoder(encoding).decode("*")).toThrow(ArgumentError);
    }
  });

  it("answers 64 random bytes for a user id, by either name", () => {
    expect(generateUserHandle).toBe(generateUserId);
    expect(configuration().encoder.decode(generateUserHandle())).toHaveLength(64);
  });

  it("reads a real Windows Hello registration only for its own challenge", () => {
    const { origin, credentialCreationOptions, authenticatorAttestationResponse } = seeds.tpm;
    const response = new AuthenticatorAttestationResponse({
      attestationObject: Base64UrlEncoder.decode(
        authenticatorAttestationResponse.attestationObject,
      ),
      clientDataJson: Base64UrlEncoder.decode(authenticatorAttestationResponse.clientDataJson),
      relyingParty: relyingPartyFor({ allowedOrigins: [origin], algorithms: ["ES256", "RS1"] }),
    });
    const challenge = Base64UrlEncoder.decode(credentialCreationOptions.challenge);
    expect(response.isValid(challenge)).toBeTruthy();
    expect(response.isValid(challenge.slice(1))).toBe(false);
  });
});
