import { serializableHash as amSerializableHash } from "@blazetrails/activemodel";
import type {
  SerializeOptions,
  Serialized,
  SerializedJson,
  TypedSerializeOptions,
} from "@blazetrails/activemodel";
import type { Base } from "./base.js";
import { kernelArray } from "@blazetrails/activesupport";
import { ActiveRecord } from "./namespaces.js";

export function serializableHash(this: Base, options?: SerializeOptions): Record<string, unknown> {
  const klass = this.constructor;
  if (klass._hasAttribute(klass.inheritanceColumn as string)) {
    options = options ? { ...options } : {};

    options.except = kernelArray(options.except).map((v) => String(v));
    options.except = [...new Set([...options.except, ...kernelArray(klass.inheritanceColumn)])];
  }

  return amSerializableHash.call(this, options);
}

/** @internal */
export function attributeNamesForSerialization(this: Base): string[] {
  return this.attributeNames();
}

export const Serialization = { serializableHash, attributeNamesForSerialization };

ActiveRecord.Serialization = Serialization;

type SerializationBase = Omit<Base, "id">;

type Wide<X> = X extends readonly (infer E)[] ? Wide<E> : string extends X ? true : never;

export type CheckedSerializeOptions<M, O> = [
  | Wide<O extends { only?: infer V } ? V : never>
  | Wide<O extends { except?: infer V } ? V : never>
  | Wide<O extends { methods?: infer V } ? V : never>
  | Wide<O extends { include?: infer V } ? V : never>,
] extends [never]
  ? TypedSerializeOptions<M, SerializationBase>
  : SerializeOptions;

type Thenable<T> = {
  then<TResult1 = T, TResult2 = never>(
    onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2>;
};

type Typed<M, O, T> =
  O extends TypedSerializeOptions<M, SerializationBase> ? T : Record<string, unknown>;

export type SerializedRecord<M, O> = Typed<
  M,
  O,
  Serialized<M, O, SerializationBase> & Thenable<Serialized<M, O, SerializationBase>>
>;

type RootArm<R, J> = R extends string
  ? string extends R
    ? Record<string, J>
    : { [K in R]: J }
  : R extends true
    ? Record<string, J>
    : R extends false | null | undefined
      ? J
      : Record<string, unknown>;

type IncludeRootInJson<M> = M extends { constructor: { includeRootInJson: infer R } } ? R : false;

type ClassRootArm<R, J> = [boolean | string] extends [R] ? J : RootArm<R, J>;

type Rooted<M, O, J> = O extends { root: infer R }
  ? RootArm<R, J>
  : ClassRootArm<IncludeRootInJson<M>, J>;

export type RootedJson<M, O> = Typed<
  M,
  Omit<O, "root">,
  Rooted<M, O, SerializedJson<M, Omit<O, "root">, SerializationBase>> &
    Thenable<Rooted<M, O, SerializedJson<M, Omit<O, "root">, SerializationBase>>>
>;
