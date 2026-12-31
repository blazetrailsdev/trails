import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { AttestationObject } from "./attestation-object.js";
import type { AttestationStatement } from "./attestation-statement/namespaces.js";
import type { AuthenticatorAssertionResponse } from "./authenticator-assertion-response.js";
import type { AuthenticatorAttestationResponse } from "./authenticator-attestation-response.js";
import type { AuthenticatorData, AuthenticatorDataFormatError } from "./authenticator-data.js";
import type { AttestedCredentialDataFormatError } from "./authenticator-data/attested-credential-data.js";
import type { AuthenticatorResponse, TYPES, VerificationError } from "./authenticator-response.js";
import type { ClientData, ClientDataMissingError } from "./client-data.js";
import type { Configuration, configuration, configure } from "./configuration.js";
import type { Credential } from "./credential.js";
import type {
  CredentialCreationOptions,
  credentialCreationOptions,
} from "./credential-creation-options.js";
import type {
  CredentialRequestOptions,
  credentialRequestOptions,
} from "./credential-request-options.js";
import type { Encoder } from "./encoder.js";
import type { Encoders, standardEncoder } from "./encoders.js";
import type { Error } from "./error.js";
import type { FakeAuthenticator } from "./fake-authenticator.js";
import type { FakeClient } from "./fake-client.js";
import type { PublicKey } from "./public-key.js";
import type { PublicKeyCredential } from "./public-key-credential.js";
import type { PublicKeyCredentialWithAssertion } from "./public-key-credential-with-assertion.js";
import type { PublicKeyCredentialWithAttestation } from "./public-key-credential-with-attestation.js";
import type { RelyingParty, RootCertificateFinderNotSupportedError } from "./relying-party.js";
import type { U2fMigrator } from "./u2f-migrator.js";
import type { VERSION } from "./version.js";
import type { generateUserHandle, generateUserId, TYPE_PUBLIC_KEY } from "./webauthn.js";

export const WebAuthn = { name: "WebAuthn" } as {
  readonly name: string;
  /** @internal */
  _configuration?: Configuration | null;
  /** @internal */
  _standardEncoder?: ReturnType<typeof standardEncoder>;
  VERSION: typeof VERSION;
  TYPE_PUBLIC_KEY: typeof TYPE_PUBLIC_KEY;
  TYPES: typeof TYPES;
  configuration: typeof configuration;
  configure: typeof configure;
  credentialCreationOptions: typeof credentialCreationOptions;
  credentialRequestOptions: typeof credentialRequestOptions;
  generateUserHandle: typeof generateUserHandle;
  generateUserId: typeof generateUserId;
  standardEncoder: typeof standardEncoder;
  AttestationObject: typeof AttestationObject;
  AttestationStatement: typeof AttestationStatement;
  AttestedCredentialDataFormatError: typeof AttestedCredentialDataFormatError;
  AuthenticatorAssertionResponse: typeof AuthenticatorAssertionResponse;
  AuthenticatorAttestationResponse: typeof AuthenticatorAttestationResponse;
  AuthenticatorData: typeof AuthenticatorData;
  AuthenticatorDataFormatError: typeof AuthenticatorDataFormatError;
  AuthenticatorResponse: typeof AuthenticatorResponse;
  ClientData: typeof ClientData;
  ClientDataMissingError: typeof ClientDataMissingError;
  Configuration: typeof Configuration;
  Credential: typeof Credential;
  CredentialCreationOptions: typeof CredentialCreationOptions;
  CredentialRequestOptions: typeof CredentialRequestOptions;
  Encoder: typeof Encoder;
  Encoders: typeof Encoders;
  Error: typeof Error;
  FakeAuthenticator?: typeof FakeAuthenticator;
  FakeClient?: typeof FakeClient;
  PublicKey: typeof PublicKey;
  PublicKeyCredential: typeof PublicKeyCredential;
  PublicKeyCredentialWithAssertion: typeof PublicKeyCredentialWithAssertion;
  PublicKeyCredentialWithAttestation: typeof PublicKeyCredentialWithAttestation;
  RelyingParty: typeof RelyingParty;
  RootCertificateFinderNotSupportedError: typeof RootCertificateFinderNotSupportedError;
  U2fMigrator?: typeof U2fMigrator;
  VerificationError: typeof VerificationError;
};

TopLevel.WebAuthn = WebAuthn;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    WebAuthn?: typeof WebAuthn;
  }
}
