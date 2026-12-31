import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base, type BaseArguments, type KeyMap } from "./base.js";

export interface CurveKeyArguments extends BaseArguments {
  crv: number | null;
  x?: Uint8Array | null;
  d?: Uint8Array | null;
}

export abstract class CurveKey extends Base {
  static readonly LABEL_CRV: number = -1;
  static readonly LABEL_X: number = -2;
  static readonly LABEL_D: number = -4;

  readonly crv: number;
  readonly d: Uint8Array | null;
  readonly x: Uint8Array | null;

  static override keywordArgumentsForInitialize = function (map: KeyMap): CurveKeyArguments {
    return {
      crv: (map.get(CurveKey.LABEL_CRV) ?? null) as number | null,
      x: (map.get(CurveKey.LABEL_X) ?? null) as Uint8Array | null,
      d: (map.get(CurveKey.LABEL_D) ?? null) as Uint8Array | null,
    };
  };

  constructor({ crv, x = null, d = null, ...keywordArguments }: CurveKeyArguments) {
    super(keywordArguments);

    if (crv == null) {
      throw new ArgumentError("Required crv is missing");
    } else if (x == null && d == null) {
      throw new ArgumentError("x and d cannot be missing simultaneously");
    } else {
      this.crv = crv;
      this.x = x;
      this.d = d;
    }
  }

  override map(): KeyMap {
    return super
      .map()
      .merge(
        new Map<number, unknown>([
          [CurveKey.LABEL_CRV, this.crv],
          [CurveKey.LABEL_X, this.x],
          [CurveKey.LABEL_D, this.d],
        ]),
      )
      .compact() as KeyMap;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CurveKey, null, "COSE::Key::CurveKey"]]);
