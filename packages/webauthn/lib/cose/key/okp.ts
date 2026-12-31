import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Base, type KeyMap } from "./base.js";
import { Curve } from "./curve.js";
import { CurveKey, type CurveKeyArguments } from "./curve-key.js";

type PKey = InstanceType<typeof OpenSSL.PKey.PKey>;

const { ASN1 } = OpenSSL;

export class OKP extends CurveKey {
  static readonly KTY_OKP = 1;

  static override enforceType = function (map: KeyMap): void {
    if (map.get(Base.LABEL_KTY) !== OKP.KTY_OKP) {
      throw new RuntimeError("Not an OKP key");
    }
  };

  static fromPkey(pkey: PKey): OKP {
    const curve = Curve.byPkeyName(pkey.oid);
    if (!curve) throw new RuntimeError(`Unsupported edwards curve ${pkey.oid}`);
    const attributes: CurveKeyArguments = { crv: curve.id };

    let asymmetricKey = pkey.publicToDer();
    const publicKeyBitString = (ASN1.decode(asymmetricKey).value as { value: Uint8Array }[]).at(
      -1,
    )!.value;
    attributes.x = publicKeyBitString;
    try {
      asymmetricKey = pkey.privateToDer();
      const privateKey = (ASN1.decode(asymmetricKey).value as { value: Uint8Array }[]).at(
        -1,
      )!.value;
      const curvePrivateKey = ASN1.decode(privateKey).value as Uint8Array;
      attributes.d = curvePrivateKey;
    } catch (e) {
      if (!(e instanceof OpenSSL.PKey.PKeyError)) throw e;
    }

    return new OKP(attributes);
  }

  override map(): KeyMap {
    return super.map().merge(new Map([[Base.LABEL_KTY, OKP.KTY_OKP]]));
  }

  toPkey(): PKey {
    const curve = this.curve();
    if (curve) {
      const privateKeyAlgo = new ASN1.Sequence([new ASN1.ObjectId(curve.pkeyName)]);
      let seq;
      if (this.d != null) {
        const version = new ASN1.Integer(0);
        const curvePrivateKey = new ASN1.OctetString(this.d).toDer();
        const privateKey = new ASN1.OctetString(curvePrivateKey);
        seq = [version, privateKeyAlgo, privateKey];
      } else {
        const publicKey = new ASN1.BitString(this.x!);
        seq = [privateKeyAlgo, publicKey];
      }

      const asymmetricKey = new ASN1.Sequence(seq);
      return OpenSSL.PKey.read(asymmetricKey.toDer());
    } else {
      throw new RuntimeError(`Unsupported curve ${this.crv}`);
    }
  }

  curve(): Curve | null {
    return Curve.find(this.crv);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => OKP, null, "COSE::Key::OKP"]]);
