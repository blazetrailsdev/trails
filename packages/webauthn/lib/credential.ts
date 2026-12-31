import { WebAuthn } from "./namespaces.js";
import type { AssertionResponseJSON } from "./authenticator-assertion-response.js";
import type { AttestationResponseJSON } from "./authenticator-attestation-response.js";
import type { CredentialJSON } from "./public-key-credential.js";
import {
  CreationOptions,
  type CreationOptionsArguments,
} from "./public-key-credential/creation-options.js";
import {
  RequestOptions,
  type RequestOptionsArguments,
} from "./public-key-credential/request-options.js";
import { PublicKeyCredentialWithAssertion } from "./public-key-credential-with-assertion.js";
import { PublicKeyCredentialWithAttestation } from "./public-key-credential-with-attestation.js";
import type { RelyingParty } from "./relying-party.js";

export function optionsForCreate(keywordArguments: CreationOptionsArguments): CreationOptions {
  return new CreationOptions(keywordArguments);
}

export function optionsForGet(keywordArguments: RequestOptionsArguments = {}): RequestOptions {
  return new RequestOptions(keywordArguments);
}

export function fromCreate(
  credential: CredentialJSON<AttestationResponseJSON>,
  { relyingParty = WebAuthn.configuration().relyingParty }: { relyingParty?: RelyingParty } = {},
): PublicKeyCredentialWithAttestation {
  return PublicKeyCredentialWithAttestation.fromClient(credential, { relyingParty });
}

export function fromGet(
  credential: CredentialJSON<AssertionResponseJSON>,
  { relyingParty = WebAuthn.configuration().relyingParty }: { relyingParty?: RelyingParty } = {},
): PublicKeyCredentialWithAssertion {
  return PublicKeyCredentialWithAssertion.fromClient(credential, { relyingParty });
}

export const Credential = {
  name: "WebAuthn::Credential",
  optionsForCreate,
  optionsForGet,
  fromCreate,
  fromGet,
} as const;

WebAuthn.Credential = Credential;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Credential, null, "WebAuthn::Credential"]]);
