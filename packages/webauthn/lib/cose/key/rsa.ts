import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Base, type BaseArguments, type KeyMap } from "./base.js";

type PKeyRSA = InstanceType<typeof OpenSSL.PKey.RSA>;
type BN = InstanceType<typeof OpenSSL.BN>;

const { ASN1 } = OpenSSL;

export interface RSAArguments extends BaseArguments {
  n: Uint8Array | null;
  e: Uint8Array | null;
  d?: Uint8Array | null;
  p?: Uint8Array | null;
  q?: Uint8Array | null;
  dp?: Uint8Array | null;
  dq?: Uint8Array | null;
  qinv?: Uint8Array | null;
}

export class RSA extends Base {
  static readonly LABEL_N = -1;
  static readonly LABEL_E = -2;
  static readonly LABEL_D = -3;
  static readonly LABEL_P = -4;
  static readonly LABEL_Q = -5;
  static readonly LABEL_DP = -6;
  static readonly LABEL_DQ = -7;
  static readonly LABEL_QINV = -8;

  static readonly KTY_RSA = 3;

  static override enforceType = function (map: KeyMap): void {
    if (map.get(Base.LABEL_KTY) !== RSA.KTY_RSA) {
      throw new RuntimeError("Not an RSA key");
    }
  };

  static fromPkey(pkey: PKeyRSA): RSA {
    const { params } = pkey;

    const attributes: RSAArguments = {
      n: params.n!.toS(2),
      e: params.e!.toS(2),
    };

    if (pkey.isPrivate()) {
      Object.assign(attributes, {
        d: params.d!.toS(2),
        p: params.p!.toS(2),
        q: params.q!.toS(2),
        dp: params.dmp1!.toS(2),
        dq: params.dmq1!.toS(2),
        qinv: params.iqmp!.toS(2),
      });
    }

    return new RSA(attributes);
  }

  readonly n: Uint8Array;
  readonly e: Uint8Array;
  readonly d: Uint8Array | null;
  readonly p: Uint8Array | null;
  readonly q: Uint8Array | null;
  readonly dp: Uint8Array | null;
  readonly dq: Uint8Array | null;
  readonly qinv: Uint8Array | null;

  constructor({
    n,
    e,
    d = null,
    p = null,
    q = null,
    dp = null,
    dq = null,
    qinv = null,
    ...keywordArguments
  }: RSAArguments) {
    super(keywordArguments);

    if (n == null) {
      throw new ArgumentError("Required public field n is missing");
    } else if (e == null) {
      throw new ArgumentError("Required public field e is missing");
    } else {
      const privateFields = { d, p, q, dp, dq, qinv };

      if (
        Object.values(privateFields).every((v) => v == null) ||
        !Object.values(privateFields).some((v) => v == null)
      ) {
        this.n = n;
        this.e = e;
        this.d = d;
        this.p = p;
        this.q = q;
        this.dp = dp;
        this.dq = dq;
        this.qinv = qinv;
      } else {
        const missing = Object.entries(privateFields).find(([_k, v]) => v == null)![0];
        throw new ArgumentError(`Incomplete private fields, ${missing} is missing`);
      }
    }
  }

  override map(): KeyMap {
    return super
      .map()
      .merge(
        new Map<number, unknown>([
          [Base.LABEL_KTY, RSA.KTY_RSA],
          [RSA.LABEL_N, this.n],
          [RSA.LABEL_E, this.e],
          [RSA.LABEL_D, this.d],
          [RSA.LABEL_P, this.p],
          [RSA.LABEL_Q, this.q],
          [RSA.LABEL_DP, this.dp],
          [RSA.LABEL_DQ, this.dq],
          [RSA.LABEL_QINV, this.qinv],
        ]),
      )
      .compact() as KeyMap;
  }

  toPkey(): PKeyRSA {
    let asn1 = new ASN1.Sequence([
      new ASN1.Integer(this.bn(this.n)),
      new ASN1.Integer(this.bn(this.e)),
    ]);
    let pkey = new OpenSSL.PKey.RSA(asn1.toDer());

    if (this.isPrivate()) {
      asn1 = new ASN1.Sequence([
        new ASN1.Integer(0),
        new ASN1.Integer(this.bn(this.n)),
        new ASN1.Integer(this.bn(this.e)),
        new ASN1.Integer(this.bn(this.d)),
        new ASN1.Integer(this.bn(this.p)),
        new ASN1.Integer(this.bn(this.q)),
        new ASN1.Integer(this.bn(this.dp)),
        new ASN1.Integer(this.bn(this.dq)),
        new ASN1.Integer(this.bn(this.qinv)),
      ]);

      pkey = new OpenSSL.PKey.RSA(asn1.toDer());
    }

    return pkey;
  }

  static override keywordArgumentsForInitialize = function (map: KeyMap): RSAArguments {
    return {
      n: (map.get(RSA.LABEL_N) ?? null) as Uint8Array | null,
      e: (map.get(RSA.LABEL_E) ?? null) as Uint8Array | null,
      d: (map.get(RSA.LABEL_D) ?? null) as Uint8Array | null,
      p: (map.get(RSA.LABEL_P) ?? null) as Uint8Array | null,
      q: (map.get(RSA.LABEL_Q) ?? null) as Uint8Array | null,
      dp: (map.get(RSA.LABEL_DP) ?? null) as Uint8Array | null,
      dq: (map.get(RSA.LABEL_DQ) ?? null) as Uint8Array | null,
      qinv: (map.get(RSA.LABEL_QINV) ?? null) as Uint8Array | null,
    };
  };

  /** @internal */
  private isPrivate(): boolean {
    return ![this.d, this.p, this.q, this.dp, this.dq, this.qinv].some((v) => v == null);
  }

  /** @internal */
  private bn(data: Uint8Array | null): BN | null {
    if (data != null) {
      return new OpenSSL.BN(data, 2);
    }
    return null;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => RSA, null, "COSE::Key::RSA"]]);
