export class CredentialEntity {
  readonly name: string;

  constructor({ name }: { name: string }) {
    this.name = name;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CredentialEntity, null, "WebAuthn::CredentialEntity"]]);
