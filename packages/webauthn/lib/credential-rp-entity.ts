import { CredentialEntity } from "./credential-entity.js";

export class CredentialRPEntity extends CredentialEntity {}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CredentialRPEntity, null, "WebAuthn::CredentialRPEntity"]]);
