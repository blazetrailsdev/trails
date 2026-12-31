import { constSet } from "@blazetrails/ruby-compat/include";
import { CBOR } from "@blazetrails/cbor";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { kernelRand } from "@blazetrails/ruby-compat/kernel-rand";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { URI } from "@blazetrails/ruby-compat/uri";
import type { AssertionResponseJSON } from "./authenticator-assertion-response.js";
import type { AttestationResponseJSON } from "./authenticator-attestation-response.js";
import { AuthenticatorData } from "./authenticator-data.js";
import { Encoder, type Encoding } from "./encoder.js";
import type { EncoderClass } from "./encoders.js";
import { FakeAuthenticator } from "./fake-authenticator.js";
import "./webauthn.js";
import { WebAuthn } from "./namespaces.js";
import type { CredentialJSON } from "./public-key-credential.js";

const TYPES = Object.freeze({ create: "webauthn.create", get: "webauthn.get" } as const);

export interface CreateArguments {
  challenge?: string | Uint8Array;
  rpId?: string | null;
  userPresent?: boolean;
  userVerified?: boolean;
  backupEligibility?: boolean;
  backupState?: boolean;
  attestedCredentialData?: boolean;
  credentialAlgorithm?: string | null;
  extensions?: object | null;
}

export interface GetArguments {
  challenge?: string | Uint8Array;
  rpId?: string | null;
  userPresent?: boolean;
  userVerified?: boolean;
  backupEligibility?: boolean;
  backupState?: boolean;
  signCount?: number | false | null;
  extensions?: object | null;
  userHandle?: string | Uint8Array | null;
  allowCredentials?: string[] | null;
}

export class FakeClient {
  static readonly TYPES = TYPES;

  readonly origin: string;
  readonly crossOrigin: boolean | null;
  readonly topOrigin: string | null;
  readonly encoding: Encoding;
  /** @internal */
  private readonly authenticator: FakeAuthenticator;
  private _encoder?: Encoder;

  constructor(
    origin?: string,
    {
      crossOrigin = null,
      topOrigin = null,
      authenticator = new FakeAuthenticator(),
      encoding = WebAuthn.configuration().encoding,
    }: {
      crossOrigin?: boolean | null;
      topOrigin?: string | null;
      authenticator?: FakeAuthenticator;
      encoding?: Encoding;
    } = {},
  ) {
    this.origin = origin === undefined ? this.fakeOrigin() : origin;
    this.crossOrigin = crossOrigin;
    this.topOrigin = topOrigin;
    this.authenticator = authenticator;
    this.encoding = encoding;
  }

  create({
    challenge = this.fakeChallenge(),
    rpId = null,
    userPresent = true,
    userVerified = false,
    backupEligibility = false,
    backupState = false,
    attestedCredentialData = true,
    credentialAlgorithm = null,
    extensions = null,
  }: CreateArguments = {}): CredentialJSON<AttestationResponseJSON> {
    rpId ??= URI.parse(this.origin).host!;

    const clientDataJson = this.dataJsonFor("create", this.encoder().decode(challenge as string));
    const clientDataHash = this.hashed(clientDataJson);

    const attestationObject = this.authenticator.makeCredential({
      rpId,
      clientDataHash,
      userPresent,
      userVerified,
      backupEligibility,
      backupState,
      attestedCredentialData,
      algorithm: credentialAlgorithm,
      extensions,
    });

    const id = attestedCredentialData
      ? AuthenticatorData.deserialize(
          hashAref(CBOR.decode(attestationObject) as object, "authData") as Uint8Array,
        ).attestedCredentialData().id
      : new TextEncoder().encode("id-for-pk-without-attested-credential-data");

    return {
      type: "public-key",
      id: this.internalEncoder().encode(id),
      rawId: this.encoder().encode(id),
      authenticatorAttachment: "platform",
      clientExtensionResults: extensions,
      response: {
        attestationObject: this.encoder().encode(attestationObject),
        clientDataJSON: this.encoder().encode(clientDataJson),
        transports: ["internal"],
      },
    };
  }

  get({
    challenge = this.fakeChallenge(),
    rpId = null,
    userPresent = true,
    userVerified = false,
    backupEligibility = false,
    backupState = false,
    signCount = null,
    extensions = null,
    userHandle = null,
    allowCredentials = null,
  }: GetArguments = {}): CredentialJSON<AssertionResponseJSON> {
    rpId ??= URI.parse(this.origin).host!;

    const clientDataJson = this.dataJsonFor("get", this.encoder().decode(challenge as string));
    const clientDataHash = this.hashed(clientDataJson);

    const assertion = this.authenticator.getAssertion({
      rpId,
      clientDataHash,
      userPresent,
      userVerified,
      backupEligibility,
      backupState,
      signCount,
      extensions,
      allowCredentials:
        allowCredentials && allowCredentials.map((credential) => this.encoder().decode(credential)),
    });

    return {
      type: "public-key",
      id: this.internalEncoder().encode(assertion.credentialId),
      rawId: this.encoder().encode(assertion.credentialId),
      clientExtensionResults: extensions,
      authenticatorAttachment: "platform",
      response: {
        clientDataJSON: this.encoder().encode(clientDataJson),
        authenticatorData: this.encoder().encode(assertion.authenticatorData),
        signature: this.encoder().encode(assertion.signature),
        userHandle: userHandle != null ? this.encoder().encode(userHandle) : null,
      },
    };
  }

  /** @internal */
  private dataJsonFor(method: keyof typeof TYPES, challenge: Uint8Array): Uint8Array {
    const data: Record<string, unknown> = {
      type: this.typeFor(method),
      challenge: this.internalEncoder().encode(challenge),
      origin: this.origin,
    };

    if (this.crossOrigin) {
      data.crossOrigin = this.crossOrigin;
    }

    if (this.topOrigin != null) {
      data.topOrigin = this.topOrigin;
    }

    return new TextEncoder().encode(JSON.stringify(data));
  }

  /** @internal */
  private encoder(): Encoder {
    return (this._encoder ??= new Encoder(this.encoding));
  }

  /** @internal */
  private internalEncoder(): EncoderClass {
    return WebAuthn.standardEncoder();
  }

  /** @internal */
  private hashed(data: Uint8Array): Uint8Array {
    return OpenSSL.Digest.SHA256.digest(data);
  }

  /** @internal */
  private fakeChallenge(): string {
    return this.encoder().encode(SecureRandom.randomBytes(32));
  }

  /** @internal */
  private fakeOrigin(): string {
    return `http://localhost${kernelRand(1000)}.test`;
  }

  /** @internal */
  private typeFor(method: keyof typeof TYPES): string {
    return TYPES[method];
  }
}

constSet(WebAuthn, "FakeClient", FakeClient);
