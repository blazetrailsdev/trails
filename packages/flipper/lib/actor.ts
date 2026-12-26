import { rbObjClass } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";

export class Actor {
  readonly flipperId: unknown;
  readonly flipperProperties: Record<string, unknown>;

  constructor(flipperId: unknown, flipperProperties: Record<string, unknown> = {}) {
    this.flipperId = flipperId;
    this.flipperProperties = flipperProperties;
  }

  eql(other: unknown): boolean {
    return (
      rbObjClass(this) === rbObjClass(other) &&
      rbEqual(this.flipperId, (other as Actor).flipperId) &&
      rbEqual(this.flipperProperties, (other as Actor).flipperProperties)
    );
  }
  declare equals: Actor["eql"];

  hash(): number {
    return rbHash(this.flipperId);
  }
}

Actor.prototype.equals = Actor.prototype.eql;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Actor, null, "Flipper::Actor"]]);
