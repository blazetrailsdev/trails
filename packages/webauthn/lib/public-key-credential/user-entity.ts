import { Entity } from "./entity.js";

export class UserEntity extends Entity {
  readonly id: string;
  readonly displayName: string | null;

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

  /** @internal */
  protected override attributes(): string[] {
    return super.attributes().concat(["id", "displayName"]);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => UserEntity, null, "WebAuthn::PublicKeyCredential::UserEntity"]]);
