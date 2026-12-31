import { include, type Included } from "@blazetrails/ruby-compat/include";
import { JSONSerializer } from "../json-serializer.js";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include JSONSerializer`; the class/interface merge is how it surfaces on the type side. */
export interface Entity extends Included<typeof JSONSerializer> {}

export class Entity {
  readonly name: string | null;

  constructor({ name }: { name: string | null }) {
    this.name = name;
  }

  /** @internal */
  protected attributes(): string[] {
    return ["name"];
  }
}

include(Entity, JSONSerializer);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Entity, null, "WebAuthn::PublicKeyCredential::Entity"]]);
