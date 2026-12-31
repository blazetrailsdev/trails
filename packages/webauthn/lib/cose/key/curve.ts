import { Struct } from "@blazetrails/ruby-compat/struct";

export class Curve extends Struct.new("id", "name", "pkeyName") {
  declare id: number;
  declare name: string;
  declare pkeyName: string;

  constructor(id: number, name: string, pkeyName: string) {
    super(id, name, pkeyName);
  }

  private static readonly _curves = new Map<number, Curve>();

  static register(id: number, name: string, pkeyName: string): Curve {
    const curve = new this(id, name, pkeyName);
    this._curves.set(id, curve);
    return curve;
  }

  static find(id: number): Curve | null {
    return this._curves.get(id) ?? null;
  }

  static byName(name: string): Curve | null {
    return [...this._curves.values()].find((curve) => curve.name === name) ?? null;
  }

  static byPkeyName(pkeyName: string): Curve | null {
    return [...this._curves.values()].find((curve) => curve.pkeyName === pkeyName) ?? null;
  }

  value(): number {
    return this.id;
  }
}

Curve.register(1, "P-256", "prime256v1");
Curve.register(2, "P-384", "secp384r1");
Curve.register(3, "P-521", "secp521r1");
Curve.register(6, "Ed25519", "ED25519");
Curve.register(7, "Ed448", "ED448");
Curve.register(8, "secp256k1", "secp256k1");

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Curve, null, "COSE::Key::Curve"]]);
