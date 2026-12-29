import { Complex } from "@blazetrails/ruby-compat/complex";
import { include, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { toF } from "@blazetrails/ruby-compat/numeric";
import { rbCNumeric } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { Builder } from "./builder.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Constant extends Builder {}

export class Constant {
  readonly value: unknown;

  constructor(value: unknown) {
    this.value = value;
  }

  evaluate(_: unknown = null): unknown {
    return this.value;
  }

  eql(other: unknown): boolean {
    return rbObjIsKindOf(other, this.constructor) && rbEqual((other as Constant).value, this.value);
  }
  declare equals: Constant["eql"];

  hash(): number {
    return rbHash([
      this.constructor,
      rbObjIsKindOf(this.value, rbCNumeric) && !(this.value instanceof Complex)
        ? toF(this.value)
        : this.value,
    ]);
  }
}

Constant.prototype.equals = Constant.prototype.eql;
include(Constant, Builder);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Constant, null, "Flipper::Expression::Constant"]]);
