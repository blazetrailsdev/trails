import { CBOR } from "@blazetrails/cbor";
import { pack } from "@blazetrails/ruby-compat/array";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { COSE } from "../cose.js";

type PKey = InstanceType<typeof OpenSSL.PKey.PKey>;
type Point = InstanceType<typeof OpenSSL.PKey.EC.Point>;

export interface FakeCredential {
  id: Uint8Array;
  publicKey: PKey | Point | InstanceType<typeof COSE.Key.EC2>;
}

export interface FakeAuthenticatorDataArguments {
  rpIdHash: Uint8Array;
  credential?: FakeCredential | null;
  signCount?: number;
  userPresent?: boolean;
  userVerified?: boolean;
  backupEligibility?: boolean;
  backupState?: boolean;
  aaguid?: Uint8Array;
  extensions?: object | null;
}

export class AuthenticatorData {
  static readonly AAGUID: Uint8Array = SecureRandom.randomBytes(16);

  readonly signCount: number;
  /** @internal */
  private readonly rpIdHash: Uint8Array;
  /** @internal */
  private readonly credential: FakeCredential | null;
  /** @internal */
  private readonly userPresent: boolean;
  /** @internal */
  private readonly userVerified: boolean;
  /** @internal */
  private readonly extensions: object | null;
  /** @internal */
  private readonly backupEligibility: boolean;
  /** @internal */
  private readonly backupState: boolean;
  private readonly _aaguid: Uint8Array;
  private _attestedCredentialData?: Uint8Array;

  constructor({
    rpIdHash,
    credential = {
      id: SecureRandom.randomBytes(16),
      publicKey: OpenSSL.PKey.EC.generate("prime256v1").publicKey!,
    },
    signCount = 0,
    userPresent = true,
    userVerified = !userPresent,
    backupEligibility = false,
    backupState = false,
    aaguid = AuthenticatorData.AAGUID,
    extensions = { fakeExtension: "fakeExtensionValue" },
  }: FakeAuthenticatorDataArguments) {
    this.rpIdHash = rpIdHash;
    this.credential = credential;
    this.signCount = signCount;
    this.userPresent = userPresent;
    this.userVerified = userVerified;
    this.backupEligibility = backupEligibility;
    this.backupState = backupState;
    this._aaguid = aaguid;
    this.extensions = extensions;
  }

  serialize(): Uint8Array {
    return concat(
      this.rpIdHash,
      this.flags(),
      this.serializedSignCount(),
      this.attestedCredentialData(),
      this.extensionData(),
    );
  }

  /** @internal */
  private flags(): Uint8Array {
    return pack(
      [
        [
          this.bit("userPresent"),
          this.reservedForFutureUseBit(),
          this.bit("userVerified"),
          this.bit("backupEligibility"),
          this.bit("backupState"),
          this.reservedForFutureUseBit(),
          this.attestedCredentialDataIncludedBit(),
          this.extensionDataIncludedBit(),
        ].join(""),
      ],
      "b*",
    );
  }

  /** @internal */
  private serializedSignCount(): Uint8Array {
    return pack([this.signCount], "L>");
  }

  /** @internal */
  private attestedCredentialData(): Uint8Array {
    if (this._attestedCredentialData === undefined) {
      if (this.credential) {
        this._attestedCredentialData = concat(
          this._aaguid,
          pack([this.credential.id.length], "n*"),
          this.credential.id,
          this.coseCredentialPublicKey(),
        );
      } else {
        this._attestedCredentialData = new Uint8Array(0);
      }
    }
    return this._attestedCredentialData;
  }

  /** @internal */
  private extensionData(): Uint8Array {
    if (this.extensions != null) {
      return CBOR.encode(this.extensions);
    } else {
      return new Uint8Array(0);
    }
  }

  /** @internal */
  private bit(flag: keyof ReturnType<AuthenticatorData["context"]>): string {
    if (this.context()[flag]) {
      return "1";
    } else {
      return "0";
    }
  }

  /** @internal */
  private attestedCredentialDataIncludedBit(): string {
    if (this.attestedCredentialData().length === 0) {
      return "0";
    } else {
      return "1";
    }
  }

  /** @internal */
  private extensionDataIncludedBit(): string {
    if (this.extensionData().length === 0) {
      return "0";
    } else {
      return "1";
    }
  }

  /** @internal */
  private reservedForFutureUseBit(): string {
    return "0";
  }

  /** @internal */
  private context(): {
    userPresent: boolean;
    userVerified: boolean;
    backupEligibility: boolean;
    backupState: boolean;
  } {
    return {
      userPresent: this.userPresent,
      userVerified: this.userVerified,
      backupEligibility: this.backupEligibility,
      backupState: this.backupState,
    };
  }

  /** @internal */
  private coseCredentialPublicKey(): Uint8Array {
    const { publicKey } = this.credential!;
    let key;
    if (publicKey instanceof OpenSSL.PKey.RSA) {
      key = COSE.Key.RSA.fromPkey(publicKey);
      key.alg = -257;
    } else if (publicKey instanceof OpenSSL.PKey.EC.Point) {
      const alg = new Map([
        [COSE.Key.Curve.byName("P-256")!.id, -7],
        [COSE.Key.Curve.byName("P-384")!.id, -35],
        [COSE.Key.Curve.byName("P-521")!.id, -36],
      ]);

      key = COSE.Key.EC2.fromPkey(publicKey);
      key.alg = alg.get(key.crv) ?? null;
    } else if (publicKey instanceof OpenSSL.PKey.PKey) {
      key = COSE.Key.OKP.fromPkey(publicKey);
      key.alg = -8;
    }

    return key!.serialize();
  }

  /** @internal */
  private keyBytes(publicKey: Point): Uint8Array {
    return publicKey.toBn().toS(2);
  }
}
