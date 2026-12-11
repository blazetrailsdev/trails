import { merge } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { Serializers } from "../namespaces.js";

export class ObjectSerializer {
  /** @internal */
  protected _template: Record<string, unknown>;

  constructor() {
    this._template = Object.freeze({
      [Serializers.OBJECT_SERIALIZER_KEY]: rbModName(this.constructor),
    });
  }

  static instance<T extends ObjectSerializer>(this: new () => T): T {
    if (!Object.hasOwn(this, "_instance")) {
      Object.defineProperty(this, "_instance", { value: new this() });
    }
    return (this as unknown as { _instance: T })._instance;
  }

  static isSerialize(argument: unknown): boolean {
    return this.instance().isSerialize(argument);
  }

  static serialize(argument: unknown): Record<string, unknown> {
    return this.instance().serialize(argument);
  }

  static deserialize(argument: Record<string, unknown> | Map<string, unknown>): unknown {
    return this.instance().deserialize(argument);
  }

  isSerialize(argument: unknown): boolean {
    return rbObjIsKindOf(argument, (this as this & { klass(): unknown }).klass());
  }

  serialize(hash: unknown): Record<string, unknown> {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- hash may be a Hash, which merge converts through to_hash
    return merge(this._template, hash as Record<string, unknown>);
  }

  deserialize(_json: Record<string, unknown> | Map<string, unknown>): unknown {
    throw new NotImplementedError(
      `${rbModName(this.constructor)} should implement a public #deserialize(hash) method`,
    );
  }
}
Serializers.ObjectSerializer = ObjectSerializer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ObjectSerializer, null, "ActiveJob::Serializers::ObjectSerializer"]]);
