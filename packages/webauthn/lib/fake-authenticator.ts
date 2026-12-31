import { constSet } from "@blazetrails/ruby-compat/include";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { AttestationObject } from "./fake-authenticator/attestation-object.js";
import { AuthenticatorData } from "./fake-authenticator/authenticator-data.js";
import { WebAuthn } from "./namespaces.js";

type PKey = InstanceType<typeof OpenSSL.PKey.PKey>;

export interface MakeCredentialArguments {
  rpId: string;
  clientDataHash: Uint8Array;
  userPresent?: boolean;
  userVerified?: boolean;
  backupEligibility?: boolean;
  backupState?: boolean;
  attestedCredentialData?: boolean;
  algorithm?: string | null;
  signCount?: number | null;
  extensions?: object | null;
}

export interface GetAssertionArguments {
  rpId: string;
  clientDataHash: Uint8Array;
  userPresent?: boolean;
  userVerified?: boolean;
  backupEligibility?: boolean;
  backupState?: boolean;
  aaguid?: Uint8Array;
  signCount?: number | false | null;
  extensions?: object | null;
  allowCredentials?: Uint8Array[] | null;
}

export class FakeAuthenticator {
  declare static readonly AttestationObject: typeof AttestationObject;
  declare static readonly AuthenticatorData: typeof AuthenticatorData;

  /** @internal */
  private readonly credentials: Map<
    string,
    Hash<Uint8Array, { credentialKey: PKey; signCount: number }>
  >;

  constructor() {
    this.credentials = new Map();
  }

  makeCredential({
    rpId,
    clientDataHash,
    userPresent = true,
    userVerified = false,
    backupEligibility = false,
    backupState = false,
    attestedCredentialData = true,
    algorithm = null,
    signCount = null,
    extensions = null,
  }: MakeCredentialArguments): Uint8Array {
    const [credentialId, credentialKey, credentialSignCount] = this.newCredential(algorithm);
    signCount ??= credentialSignCount;

    let credentials = this.credentials.get(rpId);
    if (credentials === undefined) this.credentials.set(rpId, (credentials = new Hash()));
    credentials.set(credentialId, { credentialKey, signCount: signCount + 1 });

    return new AttestationObject({
      clientDataHash,
      rpIdHash: this.hashed(rpId),
      credentialId,
      credentialKey,
      userPresent,
      userVerified,
      backupEligibility,
      backupState,
      attestedCredentialData,
      signCount,
      extensions,
    }).serialize();
  }

  getAssertion({
    rpId,
    clientDataHash,
    userPresent = true,
    userVerified = false,
    backupEligibility = false,
    backupState = false,
    aaguid = AuthenticatorData.AAGUID,
    signCount = null,
    extensions = null,
    allowCredentials = null,
  }: GetAssertionArguments): {
    credentialId: Uint8Array;
    authenticatorData: Uint8Array;
    signature: Uint8Array;
  } {
    const credentialOptions = this.credentials.get(rpId);

    if (credentialOptions) {
      const allowedCredentials = (allowCredentials ??= [...credentialOptions.keys()]);
      const credentialId = [...credentialOptions.keys()].find((id) =>
        allowedCredentials.some((other) => rbEqual(id, other)),
      );
      if (credentialId === undefined) {
        throw new RuntimeError(
          `No matching credentials (allowed=${rbInspect(allowCredentials)}) ` +
            `found for RP ${rpId} among credentials=${rbInspect(credentialOptions)}`,
        );
      }

      const credential = credentialOptions.get(credentialId)!;
      const { credentialKey } = credential;
      const credentialSignCount = credential.signCount;

      const authenticatorData = new AuthenticatorData({
        rpIdHash: this.hashed(rpId),
        userPresent,
        userVerified,
        backupEligibility,
        backupState,
        aaguid,
        credential: null,
        signCount: signCount != null && signCount !== false ? signCount : credentialSignCount,
        extensions,
      }).serialize();

      const signatureDigestAlgorithm =
        credentialKey instanceof OpenSSL.PKey.RSA || credentialKey instanceof OpenSSL.PKey.EC
          ? "SHA256"
          : null;
      const signature = credentialKey.sign(
        signatureDigestAlgorithm,
        concat(authenticatorData, clientDataHash),
      );
      credential.signCount += 1;

      return { credentialId, authenticatorData, signature };
    } else {
      throw new RuntimeError(`No credentials found for RP ${rpId}`);
    }
  }

  /** @internal */
  private newCredential(algorithm: string | null): [Uint8Array, PKey, number] {
    algorithm ??= "ES256";
    let credentialKey;
    switch (algorithm) {
      case "ES256":
        credentialKey = OpenSSL.PKey.EC.generate("prime256v1");
        break;
      case "RS256":
        credentialKey = new OpenSSL.PKey.RSA(2048);
        break;
      case "EdDSA":
        credentialKey = OpenSSL.PKey.generateKey("ED25519");
        break;
      default:
        throw new RuntimeError(`Unsupported algorithm ${algorithm}`);
    }

    return [SecureRandom.randomBytes(16), credentialKey, 0];
  }

  /** @internal */
  private hashed(target: string): Uint8Array {
    return OpenSSL.Digest.SHA256.digest(target);
  }
}

constSet(WebAuthn, "FakeAuthenticator", FakeAuthenticator);
constSet(FakeAuthenticator, "AttestationObject", AttestationObject);
constSet(FakeAuthenticator, "AuthenticatorData", AuthenticatorData);
