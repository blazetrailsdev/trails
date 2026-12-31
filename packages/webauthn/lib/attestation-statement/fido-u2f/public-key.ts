import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { COSE } from "../../cose.js";

type EC2 = InstanceType<typeof COSE.Key.EC2>;

const COORDINATE_LENGTH = 32;
const UNCOMPRESSED_FORM_INDICATOR = Uint8Array.of(0x04);

export class PublicKey {
  static readonly COORDINATE_LENGTH = COORDINATE_LENGTH;
  static readonly UNCOMPRESSED_FORM_INDICATOR = UNCOMPRESSED_FORM_INDICATOR;

  static isUncompressedPoint(data: Uint8Array): boolean {
    return (
      data.length === UNCOMPRESSED_FORM_INDICATOR.length + COORDINATE_LENGTH * 2 &&
      data[0] === UNCOMPRESSED_FORM_INDICATOR[0]
    );
  }

  /** @internal */
  private readonly data: Uint8Array;
  private _coseKey?: EC2;

  constructor(data: Uint8Array) {
    this.data = data;
  }

  isValid(): boolean {
    return (
      this.data.length >= COORDINATE_LENGTH * 2 &&
      this.coseKey().x!.length === COORDINATE_LENGTH &&
      this.coseKey().y!.length === COORDINATE_LENGTH &&
      this.coseKey().alg === COSE.Algorithm.byName("ES256")!.id
    );
  }

  toUncompressedPoint(): Uint8Array {
    return concat(UNCOMPRESSED_FORM_INDICATOR, this.coseKey().x!, this.coseKey().y!);
  }

  /** @internal */
  private coseKey(): EC2 {
    return (this._coseKey ??= COSE.Key.EC2.deserialize(this.data));
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => PublicKey, null, "WebAuthn::AttestationStatement::FidoU2f::PublicKey"]]);
