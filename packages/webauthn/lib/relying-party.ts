import { rbObjClassname, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { Credential } from "./credential.js";
import { Encoder, type Encoding } from "./encoder.js";
import { Error } from "./error.js";
import { WebAuthn } from "./namespaces.js";
import type {
  CreationOptions,
  CreationOptionsArguments,
} from "./public-key-credential/creation-options.js";
import type {
  RequestOptions,
  RequestOptionsArguments,
} from "./public-key-credential/request-options.js";
import type { CredentialJSON } from "./public-key-credential.js";
import type { AssertionResponseJSON } from "./authenticator-assertion-response.js";
import type { AttestationResponseJSON } from "./authenticator-attestation-response.js";
import type { PublicKeyCredentialWithAssertion } from "./public-key-credential-with-assertion.js";
import type { PublicKeyCredentialWithAttestation } from "./public-key-credential-with-attestation.js";

type Certificate = InstanceType<typeof OpenSSL.X509.Certificate>;
export type Origins = readonly string[] | ReadonlySet<string>;

export interface RootCertificatesFinder {
  find(options: {
    attestationFormat: string;
    aaguid: string | null;
    attestationCertificateKeyId: string | null;
  }): readonly Certificate[] | null | undefined;
}

export interface RelyingPartyOptions {
  algorithms?: string[];
  encoding?: Encoding;
  allowedOrigins?: Origins | string | null;
  allowedTopOrigins?: Origins | string | null;
  origin?: string | null;
  id?: string | null;
  name?: string | null;
  verifyAttestationStatement?: boolean;
  verifyCrossOrigin?: boolean;
  credentialOptionsTimeout?: number;
  silentAuthentication?: boolean;
  acceptableAttestationTypes?: string[];
  attestationRootCertificatesFinders?: RootCertificatesFinder | readonly RootCertificatesFinder[];
  legacyU2fAppid?: string | null;
}

export interface StoredCredential {
  publicKey: string;
  signCount: number | bigint | null;
}

export interface VerifyRegistrationOptions {
  userPresence?: boolean | null;
  userVerification?: boolean | null;
}

export interface VerifyAuthenticationOptions extends VerifyRegistrationOptions {
  publicKey?: string | null;
  signCount?: number | bigint | null;
}

export class RootCertificateFinderNotSupportedError extends Error {}

export class RelyingParty {
  static readonly DEFAULT_ALGORITHMS: readonly string[] = Object.freeze(
    ["ES256", "PS256", "RS256"].filter((algorithm) => algorithm != null),
  );

  static ifPssSupported(algorithm: string): string | null {
    return "verifyPss" in OpenSSL.PKey.RSA.prototype ? algorithm : null;
  }

  algorithms: string[];
  encoding: Encoding;
  id: string | null;
  name: string | null;
  verifyAttestationStatement: boolean;
  verifyCrossOrigin: boolean;
  credentialOptionsTimeout: number;
  silentAuthentication: boolean;
  acceptableAttestationTypes: string[];
  legacyU2fAppid: string | null;
  private _allowedOrigins!: Origins | null;
  private _allowedTopOrigins!: Origins | null;
  private _attestationRootCertificatesFinders!: readonly RootCertificatesFinder[];
  private _encoder?: Encoder;

  constructor({
    algorithms = [...RelyingParty.DEFAULT_ALGORITHMS],
    encoding = Encoder.STANDARD_ENCODING,
    allowedOrigins = null,
    allowedTopOrigins = null,
    origin = null,
    id = null,
    name = null,
    verifyAttestationStatement = true,
    verifyCrossOrigin = false,
    credentialOptionsTimeout = 300_000,
    silentAuthentication = false,
    acceptableAttestationTypes = ["None", "Self", "Basic", "AttCA", "Basic_or_AttCA", "AnonCA"],
    attestationRootCertificatesFinders = [],
    legacyU2fAppid = null,
  }: RelyingPartyOptions = {}) {
    this.algorithms = algorithms;
    this.encoding = encoding;
    this.allowedOrigins = allowedOrigins;
    this.allowedTopOrigins = allowedTopOrigins;
    this.id = id;
    this.name = name;
    this.verifyAttestationStatement = verifyAttestationStatement;
    this.verifyCrossOrigin = verifyCrossOrigin;
    this.credentialOptionsTimeout = credentialOptionsTimeout;
    this.silentAuthentication = silentAuthentication;
    this.acceptableAttestationTypes = acceptableAttestationTypes;
    this.legacyU2fAppid = legacyU2fAppid;
    this.origin = origin;
    this.attestationRootCertificatesFinders = attestationRootCertificatesFinders;
  }

  get allowedOrigins(): Origins | null {
    return this._allowedOrigins;
  }

  get allowedTopOrigins(): Origins | null {
    return this._allowedTopOrigins;
  }

  get attestationRootCertificatesFinders(): readonly RootCertificatesFinder[] {
    return this._attestationRootCertificatesFinders;
  }

  set allowedOrigins(origins: Origins | string | null | undefined) {
    if (origins != null && !Array.isArray(origins)) {
      warn(
        `DEPRECATION WARNING: Passing a ${rbObjClassname(origins)} to \`allowed_origins\` is deprecated ` +
          "and will raise an error in a future version. Please use an Array instead.",
      );
    }

    this._allowedOrigins = typeof origins === "string" ? [origins] : (origins ?? null);
  }

  set allowedTopOrigins(origins: Origins | string | null | undefined) {
    if (origins != null && !Array.isArray(origins)) {
      warn(
        `DEPRECATION WARNING: Passing a ${rbObjClassname(origins)} to \`allowed_top_origins\` is deprecated ` +
          "and will raise an error in a future version. Please use an Array instead.",
      );
    }

    this._allowedTopOrigins = typeof origins === "string" ? [origins] : (origins ?? null);
  }

  get encoder(): Encoder {
    return (this._encoder ??= new Encoder(this.encoding));
  }

  set attestationRootCertificatesFinders(
    finders: RootCertificatesFinder | readonly RootCertificatesFinder[],
  ) {
    if (finders == null || typeof finders !== "object" || !(Symbol.iterator in finders)) {
      finders = [finders];
    }

    for (const finder of finders) {
      if (!rbObjRespondTo(finder, "find")) {
        throw new RootCertificateFinderNotSupportedError("Finder must implement `find` method");
      }
    }

    this._attestationRootCertificatesFinders = finders;
  }

  optionsForRegistration(keywordArguments: CreationOptionsArguments): CreationOptions {
    return Credential.optionsForCreate({ ...keywordArguments, relyingParty: this });
  }

  verifyRegistration(
    rawCredential: CredentialJSON<AttestationResponseJSON>,
    challenge: string,
    { userPresence = null, userVerification = null }: VerifyRegistrationOptions = {},
  ): PublicKeyCredentialWithAttestation {
    const webauthnCredential = Credential.fromCreate(rawCredential, { relyingParty: this });

    return (
      webauthnCredential.verify(challenge, { userPresence, userVerification }) && webauthnCredential
    );
  }

  optionsForAuthentication(keywordArguments: RequestOptionsArguments = {}): RequestOptions {
    return Credential.optionsForGet({ ...keywordArguments, relyingParty: this });
  }

  async verifyAuthentication(
    rawCredential: CredentialJSON<AssertionResponseJSON>,
    challenge: string,
    options?: VerifyAuthenticationOptions,
  ): Promise<PublicKeyCredentialWithAssertion>;
  async verifyAuthentication<T extends StoredCredential>(
    rawCredential: CredentialJSON<AssertionResponseJSON>,
    challenge: string,
    options: VerifyAuthenticationOptions | undefined,
    block: (webauthnCredential: PublicKeyCredentialWithAssertion) => T | PromiseLike<T>,
  ): Promise<[PublicKeyCredentialWithAssertion, T]>;
  async verifyAuthentication<T extends StoredCredential>(
    rawCredential: CredentialJSON<AssertionResponseJSON>,
    challenge: string,
    {
      userPresence = null,
      userVerification = null,
      publicKey = null,
      signCount = null,
    }: VerifyAuthenticationOptions = {},
    block?: (webauthnCredential: PublicKeyCredentialWithAssertion) => T | PromiseLike<T>,
  ): Promise<PublicKeyCredentialWithAssertion | [PublicKeyCredentialWithAssertion, T]> {
    const webauthnCredential = Credential.fromGet(rawCredential, { relyingParty: this });

    const storedCredential = block ? await block(webauthnCredential) : null;

    return (
      webauthnCredential.verify(challenge, {
        publicKey: publicKey ?? storedCredential!.publicKey,
        signCount: signCount ?? storedCredential!.signCount,
        userPresence,
        userVerification,
      }) && (block ? [webauthnCredential, storedCredential!] : webauthnCredential)
    );
  }

  get origin(): string | null {
    warn(
      "DEPRECATION WARNING: `WebAuthn.origin` is deprecated and returns `nil` " +
        "when `WebAuthn.allowed_origins` contains more than one origin. " +
        "It will be removed in future. Please use `WebAuthn.allowed_origins` instead.",
    );

    const allowedOrigins = this.allowedOrigins && [...this.allowedOrigins];
    return allowedOrigins?.length === 1 ? allowedOrigins[0] : null;
  }

  set origin(newOrigin: string | null) {
    if (newOrigin == null) return;

    warn(
      "DEPRECATION WARNING: `WebAuthn.origin=` is deprecated and will be removed in future. " +
        "Please use `WebAuthn.allowed_origins=` instead " +
        "that also allows configuring multiple origins per Relying Party",
    );

    this._allowedOrigins ??= [newOrigin];
  }
}

WebAuthn.RelyingParty = RelyingParty;
WebAuthn.RootCertificateFinderNotSupportedError = RootCertificateFinderNotSupportedError;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => RelyingParty, null, "WebAuthn::RelyingParty"],
  [
    () => RootCertificateFinderNotSupportedError,
    null,
    "WebAuthn::RootCertificateFinderNotSupportedError",
  ],
]);
