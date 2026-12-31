import { Entity } from "./entity.js";

export class RPEntity extends Entity {
  readonly id: string | null;

  constructor({ id = null, ...keywordArguments }: { id?: string | null; name: string | null }) {
    super(keywordArguments);

    this.id = id;
  }

  /** @internal */
  protected override attributes(): string[] {
    return super.attributes().concat(["id"]);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => RPEntity, null, "WebAuthn::PublicKeyCredential::RPEntity"]]);
