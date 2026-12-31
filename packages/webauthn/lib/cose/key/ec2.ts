import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { Base, type KeyMap } from "./base.js";
import { Curve } from "./curve.js";
import { CurveKey, type CurveKeyArguments } from "./curve-key.js";

type EC = InstanceType<typeof OpenSSL.PKey.EC>;
type Group = InstanceType<typeof OpenSSL.PKey.EC.Group>;
type Point = InstanceType<typeof OpenSSL.PKey.EC.Point>;

const { ASN1, BN } = OpenSSL;

export interface EC2Arguments extends CurveKeyArguments {
  y?: Uint8Array | null;
}

export class EC2 extends CurveKey {
  static readonly LABEL_Y = -3;

  static readonly KTY_EC2 = 2;

  static readonly ZERO_BYTE: Uint8Array = Uint8Array.of(0);

  static override enforceType = function (map: KeyMap): void {
    if (map.get(Base.LABEL_KTY) !== EC2.KTY_EC2) {
      throw new RuntimeError("Not an EC2 key");
    }
  };

  static fromPkey(pkey: EC | Point): EC2 {
    const curve = Curve.byPkeyName(pkey.group.curveName);
    if (!curve) throw new RuntimeError(`Unsupported EC curve ${pkey.group.curveName}`);

    let publicKey, privateKey, x, y, d;
    if (pkey instanceof OpenSSL.PKey.EC.Point) {
      publicKey = pkey;
    } else if (pkey instanceof OpenSSL.PKey.EC) {
      publicKey = pkey.publicKey;
      privateKey = pkey.privateKey;
    } else {
      throw new RuntimeError("Unsupported");
    }

    if (publicKey) {
      const bytes = publicKey.toBn().toS(2).slice(1);

      const coordinateLength = bytes.length / 2;

      x = bytes.slice(0, coordinateLength);
      y = bytes.slice(coordinateLength);
    }

    if (privateKey) {
      d = privateKey.toS(2);
    }

    return new EC2({ crv: curve.id, x, y, d });
  }

  readonly y: Uint8Array | null;

  constructor({ y = null, ...keywordArguments }: EC2Arguments) {
    if ((y == null || keywordArguments.x == null) && keywordArguments.d == null) {
      throw new ArgumentError("Both x and y are required if d is missing");
    } else {
      super(keywordArguments);

      this.y = y;
    }
  }

  override map(): KeyMap {
    return super
      .map()
      .merge(
        new Map<number, unknown>([
          [Base.LABEL_KTY, EC2.KTY_EC2],
          [EC2.LABEL_Y, this.y],
        ]),
      )
      .compact() as KeyMap;
  }

  toPkey(): EC {
    const curve = this.curve();
    if (curve) {
      const group = new OpenSSL.PKey.EC.Group(curve.pkeyName);
      const publicKeyBn = new BN(
        concat(
          Uint8Array.of(0x04),
          this.padCoordinate(group, this.x!),
          this.padCoordinate(group, this.y!),
        ),
        2,
      );
      const publicKeyPoint = new OpenSSL.PKey.EC.Point(group, publicKeyBn);

      let asn1 = new ASN1.Sequence([
        new ASN1.Sequence([new ASN1.ObjectId("id-ecPublicKey"), new ASN1.ObjectId(curve.pkeyName)]),
        new ASN1.BitString(publicKeyPoint.toOctetString("uncompressed")),
      ]);

      if (this.d != null) {
        asn1 = new ASN1.Sequence([
          new ASN1.Integer(1),
          new ASN1.OctetString(new BN(this.d, 2).toS(2)),
          new ASN1.ObjectId(curve.pkeyName, 0, "EXPLICIT"),
          new ASN1.BitString(publicKeyPoint.toOctetString("uncompressed"), 1, "EXPLICIT"),
        ]);

        const der = asn1.toDer();
        return new OpenSSL.PKey.EC(der);
      }

      return new OpenSSL.PKey.EC(asn1.toDer());
    } else {
      throw new RuntimeError(`Unsupported curve ${this.crv}`);
    }
  }

  curve(): Curve | null {
    return Curve.find(this.crv);
  }

  static override keywordArgumentsForInitialize = function (map: KeyMap): EC2Arguments {
    return {
      ...CurveKey.keywordArgumentsForInitialize(map),
      y: (map.get(EC2.LABEL_Y) ?? null) as Uint8Array | null,
    };
  };

  padCoordinate(group: Group, coordinate: Uint8Array): Uint8Array {
    const coordinateLength = Math.floor((group.degree + 7) / 8);
    const paddingRequired = coordinateLength - coordinate.length;
    if (paddingRequired <= 0) return coordinate;

    return concat(...Array<Uint8Array>(paddingRequired).fill(EC2.ZERO_BYTE), coordinate);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => EC2, null, "COSE::Key::EC2"]]);
