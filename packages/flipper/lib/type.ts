import { rbObjClass } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";

export class Type<V = unknown> {
  static wrap<T>(this: new (value: never) => T, valueOrInstance: unknown): T {
    if (valueOrInstance instanceof this) return valueOrInstance;
    return new this(valueOrInstance as never);
  }

  /** @internal */
  protected _value!: V;

  get value(): V {
    return this._value;
  }

  eql(other: unknown): boolean {
    return rbObjClass(this) === rbObjClass(other) && rbEqual(this.value, (other as Type).value);
  }
  declare equals: Type["eql"];
}

Type.prototype.equals = Type.prototype.eql;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Type, null, "Flipper::Type"]]);
