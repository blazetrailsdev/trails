import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Record, concat, uint, type Read } from "./bin-data.js";
import {
  ALG_ECC,
  ALG_ECDSA,
  ALG_NULL,
  ALG_RSA,
  ALG_RSAPSS,
  ALG_RSASSA,
  ECC_NIST_P256,
  ECC_NIST_P384,
  ECC_NIST_P521,
} from "./constants.js";
import { TPM } from "./namespaces.js";
import { SizedBuffer } from "./sized-buffer.js";
import { SEccParms } from "./t-public/s-ecc-parms.js";
import { SRsaParms } from "./t-public/s-rsa-parms.js";
import { TpmsEccPoint } from "./tpms-ecc-point.js";

type EC = InstanceType<typeof OpenSSL.PKey.EC>;
type RSA = InstanceType<typeof OpenSSL.PKey.RSA>;
type BN = InstanceType<typeof OpenSSL.BN>;

const BYTE_LENGTH = 8;

const CURVE_TPM_TO_OPENSSL: Readonly<{ [curveId: number]: string }> = Object.freeze({
  [ECC_NIST_P256]: "prime256v1",
  [ECC_NIST_P384]: "secp384r1",
  [ECC_NIST_P521]: "secp521r1",
});

const BN_BASE = 2;
const RSA_KEY_DEFAULT_PUBLIC_EXPONENT = 2 ** 16 + 1;
const ECC_UNCOMPRESSED_POINT_INDICATOR = Uint8Array.of(0x04);

export class TPublic extends Record {
  static readonly SEccParms = SEccParms;
  static readonly SRsaParms = SRsaParms;
  static readonly BYTE_LENGTH = BYTE_LENGTH;
  static readonly CURVE_TPM_TO_OPENSSL = CURVE_TPM_TO_OPENSSL;
  static readonly BN_BASE = BN_BASE;
  static readonly RSA_KEY_DEFAULT_PUBLIC_EXPONENT = RSA_KEY_DEFAULT_PUBLIC_EXPONENT;
  static readonly ECC_UNCOMPRESSED_POINT_INDICATOR = ECC_UNCOMPRESSED_POINT_INDICATOR;

  static deserialize(io: Uint8Array): TPublic {
    return this.read(io);
  }

  /** @noRailsEquivalent PERMANENT */
  algType = 0;
  /** @noRailsEquivalent PERMANENT */
  nameAlg = 0;
  /** @noRailsEquivalent PERMANENT */
  readonly authPolicy = new SizedBuffer(`${this.debugName}.auth_policy`);
  private readonly _parameters = {
    [ALG_ECC]: new SEccParms(`${this.debugName}.parameters`),
    [ALG_RSA]: new SRsaParms(`${this.debugName}.parameters`),
  };
  private readonly _unique = {
    [ALG_ECC]: new TpmsEccPoint(`${this.debugName}.unique`),
    [ALG_RSA]: new SizedBuffer(`${this.debugName}.unique`),
  };

  /** @noRailsEquivalent PERMANENT */
  get parameters(): SEccParms | SRsaParms {
    return this._parameters[this.choice("parameters")];
  }

  /** @noRailsEquivalent PERMANENT */
  get unique(): TpmsEccPoint | SizedBuffer {
    return this._unique[this.choice("unique")];
  }

  private choice(field: string): typeof ALG_ECC | typeof ALG_RSA {
    if (this.algType === ALG_ECC || this.algType === ALG_RSA) return this.algType;
    throw new IndexError(
      `selection '${this.algType}' does not exist in :choices for ${this.debugName}.${field}`,
    );
  }

  /** @noRailsEquivalent PERMANENT */
  override doRead(io: Read): void {
    this.algType = io.readUint(2);
    this.nameAlg = io.readUint(2);
    io.readbytes(4);
    this.authPolicy.doRead(io);
    this.parameters.doRead(io);
    this.unique.doRead(io);
  }

  /** @noRailsEquivalent PERMANENT */
  override toBinaryS(): Uint8Array {
    return concat(
      uint(this.algType, 2),
      uint(this.nameAlg, 2),
      new Uint8Array(4),
      this.authPolicy.toBinaryS(),
      this.parameters.toBinaryS(),
      this.unique.toBinaryS(),
    );
  }

  isRsa(): boolean {
    return this.algType === ALG_RSA;
  }

  isEcc(): boolean {
    return this.algType === ALG_ECC;
  }

  key(): EC | RSA | null {
    if (this.parameters.symmetric === ALG_NULL) {
      if (this.isEcc()) {
        return this.eccKey();
      } else if (this.isRsa()) {
        return this.rsaKey();
      } else {
        throw new RuntimeError(`Type ${this.algType} not supported`);
      }
    }
    return null;
  }

  opensslCurveName(): string | null {
    if (this.isEcc()) {
      const { curveId } = this.parameters as SEccParms;
      if (Object.hasOwn(CURVE_TPM_TO_OPENSSL, curveId)) return CURVE_TPM_TO_OPENSSL[curveId];
      throw new RuntimeError(`Unknown curve ${curveId}`);
    }
    return null;
  }

  /** @internal */
  private eccKey(): EC | null {
    try {
      switch (this.parameters.scheme) {
        case ALG_ECDSA:
        case ALG_NULL: {
          const unique = this.unique as TpmsEccPoint;
          const group = new OpenSSL.PKey.EC.Group(this.opensslCurveName()!);
          const point = new OpenSSL.PKey.EC.Point(
            group,
            this.bn(concat(ECC_UNCOMPRESSED_POINT_INDICATOR, unique.x.buffer, unique.y.buffer)),
          );

          const { ASN1 } = OpenSSL;
          const asn1 = new ASN1.Sequence([
            new ASN1.Sequence([
              new ASN1.ObjectId("id-ecPublicKey"),
              new ASN1.ObjectId(group.curveName),
            ]),
            new ASN1.BitString(point.toOctetString("uncompressed")),
          ]);

          return new OpenSSL.PKey.EC(asn1.toDer());
        }
      }
      return null;
    } catch (e) {
      if (e instanceof OpenSSL.PKey.EC.Point.Error) return null;
      throw e;
    }
  }

  /** @internal */
  private rsaKey(): RSA | null {
    switch (this.parameters.scheme) {
      case ALG_RSASSA:
      case ALG_RSAPSS:
      case ALG_NULL: {
        const n = (this.unique as SizedBuffer).buffer;

        if (Math.floor((this.parameters as SRsaParms).keyBits / BYTE_LENGTH) === n.length) {
          const { ASN1 } = OpenSSL;
          const asn1 = new ASN1.Sequence([
            new ASN1.Integer(this.bn(n)),
            new ASN1.Integer(this.bn(RSA_KEY_DEFAULT_PUBLIC_EXPONENT)),
          ]);

          return new OpenSSL.PKey.RSA(asn1.toDer());
        }
      }
    }
    return null;
  }

  /** @internal */
  private bn(data: Uint8Array | number): BN {
    return typeof data === "number" ? new OpenSSL.BN(data) : new OpenSSL.BN(data, BN_BASE);
  }
}

TPM.TPublic = TPublic;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TPublic, null, "TPM::TPublic"]]);
