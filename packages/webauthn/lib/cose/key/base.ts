import { CBOR } from "@blazetrails/cbor";
import { Hash } from "@blazetrails/ruby-compat/hash";

export type Label = number;
export type KeyMap = Hash<Label, unknown>;

export interface BaseArguments {
  kid?: Uint8Array | null;
  alg?: number | null;
  keyOps?: unknown;
  baseIv?: Uint8Array | null;
}

export class Base {
  static readonly LABEL_BASE_IV = 5;
  static readonly LABEL_KEY_OPS = 4;
  static readonly LABEL_ALG = 3;
  static readonly LABEL_KID = 2;
  static readonly LABEL_KTY = 1;

  /** @noRailsEquivalent PERMANENT */
  declare static enforceType: (map: KeyMap) => void;
  /** @noRailsEquivalent PERMANENT */
  declare static keywordArgumentsForInitialize: (map: KeyMap) => object;

  static deserialize<T extends Base>(this: KeyClass<T>, cbor: Uint8Array): T {
    return (this as unknown as typeof Base & KeyClass<T>).fromMap(CBOR.decode(cbor) as KeyMap);
  }

  static fromMap<T extends Base>(this: KeyClass<T>, map: KeyMap): T {
    const klass = this as unknown as typeof Base;
    klass.enforceType(map);

    return new klass({
      baseIv: (map.get(Base.LABEL_BASE_IV) ?? null) as Uint8Array | null,
      keyOps: map.get(Base.LABEL_KEY_OPS) ?? null,
      alg: (map.get(Base.LABEL_ALG) ?? null) as number | null,
      kid: (map.get(Base.LABEL_KID) ?? null) as Uint8Array | null,
      ...klass.keywordArgumentsForInitialize(map),
    }) as T;
  }

  kid: Uint8Array | null;
  alg: number | null;
  keyOps: unknown;
  baseIv: Uint8Array | null;

  constructor({ kid = null, alg = null, keyOps = null, baseIv = null }: BaseArguments = {}) {
    this.kid = kid;
    this.alg = alg;
    this.keyOps = keyOps;
    this.baseIv = baseIv;
  }

  serialize(): Uint8Array {
    return CBOR.encode(this.map());
  }

  map(): KeyMap {
    return new Hash<Label, unknown>()
      .merge(
        new Map([
          [Base.LABEL_BASE_IV, this.baseIv],
          [Base.LABEL_KEY_OPS, this.keyOps],
          [Base.LABEL_ALG, this.alg],
          [Base.LABEL_KID, this.kid],
        ]),
      )
      .compact() as KeyMap;
  }
}

export type KeyClass<T extends Base> = new (keywordArguments: never) => T;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Base, null, "COSE::Key::Base"]]);
