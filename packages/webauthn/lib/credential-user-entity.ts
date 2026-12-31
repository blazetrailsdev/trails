import { CredentialEntity } from "./credential-entity.js";

export class CredentialUserEntity extends CredentialEntity {
  readonly id: string;
  readonly displayName: string;

  constructor({
    id,
    displayName = null,
    ...keywordArguments
  }: {
    id: string;
    displayName?: string | null;
    name: string;
  }) {
    super(keywordArguments);

    this.id = id;
    this.displayName = displayName ?? this.name;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CredentialUserEntity, null, "WebAuthn::CredentialUserEntity"]]);
