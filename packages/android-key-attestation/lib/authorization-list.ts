import { fetch } from "@blazetrails/ruby-compat/hash";
import type { ASN1Data } from "@blazetrails/ruby-compat/openssl-asn1";
import type { BN } from "@blazetrails/ruby-compat/openssl-bn";
import { AndroidKeyAttestation } from "./namespaces.js";

export type Purpose = "encrypt" | "decrypt" | "sign" | "verify" | "deriveKey" | "wrapKey";
export type Origin = "generated" | "derived" | "imported" | "unknown";

export class AuthorizationList {
  static readonly PURPOSE_TAG = 1;
  static readonly ALGORITHM_TAG = 2;
  static readonly KEY_SIZE_TAG = 3;
  static readonly DIGEST_TAG = 5;
  static readonly PADDING_TAG = 6;
  static readonly EC_CURVE_TAG = 10;
  static readonly RSA_PUBLIC_EXPONENT_TAG = 200;
  static readonly ROLLBACK_RESISTANCE_TAG = 303;
  static readonly ACTIVE_DATE_TIME_TAG = 400;
  static readonly ORIGINATION_EXPIRE_DATE_TIME_TAG = 401;
  static readonly USAGE_EXPIRE_DATE_TIME_TAG = 402;
  static readonly NO_AUTH_REQUIRED_TAG = 503;
  static readonly USER_AUTH_TYPE_TAG = 504;
  static readonly AUTH_TIMEOUT_TAG = 505;
  static readonly ALLOW_WHILE_ON_BODY_TAG = 506;
  static readonly TRUSTED_USER_PRESENCE_REQUIRED_TAG = 507;
  static readonly TRUSTED_CONFIRMATION_REQUIRED_TAG = 508;
  static readonly UNLOCK_DEVICE_REQUIRED_TAG = 509;
  static readonly ALL_APPLICATIONS_TAG = 600;
  static readonly APPLICATION_ID_TAG = 601;
  static readonly CREATION_DATE_TIME_TAG = 701;
  static readonly ORIGIN_TAG = 702;
  static readonly ROOT_OF_TRUST_TAG = 704;
  static readonly OS_VERSION_TAG = 705;
  static readonly OS_PATCH_LEVEL_TAG = 706;
  static readonly ATTESTATION_APPLICATION_ID_TAG = 709;
  static readonly ATTESTATION_ID_BRAND_TAG = 710;
  static readonly ATTESTATION_ID_DEVICE_TAG = 711;
  static readonly ATTESTATION_ID_PRODUCT_TAG = 712;
  static readonly ATTESTATION_ID_SERIAL_TAG = 713;
  static readonly ATTESTATION_ID_IMEI_TAG = 714;
  static readonly ATTESTATION_ID_MEID_TAG = 715;
  static readonly ATTESTATION_ID_MANUFACTURER_TAG = 716;
  static readonly ATTESTATION_ID_MODEL_TAG = 717;
  static readonly VENDOR_PATCH_LEVEL_TAG = 718;
  static readonly BOOT_PATCH_LEVEL_TAG = 719;

  static readonly PURPOSE_ENUM: Map<number, Purpose> = new Map<number, Purpose>([
    [0, "encrypt"],
    [1, "decrypt"],
    [2, "sign"],
    [3, "verify"],
    [4, "deriveKey"],
    [5, "wrapKey"],
  ]);
  static readonly ORIGIN_ENUM: Map<number, Origin> = new Map<number, Origin>([
    [0, "generated"],
    [1, "derived"],
    [2, "imported"],
    [3, "unknown"],
  ]);

  /** @internal */
  private readonly sequence: ASN1Data[];

  constructor(sequence: ASN1Data[]) {
    this.sequence = sequence;
  }

  purpose(): Purpose[] | null {
    const integers = this.findOptionalIntegerSet(AuthorizationList.PURPOSE_TAG);
    return integers?.map((i) => fetch(AuthorizationList.PURPOSE_ENUM, i) as Purpose) ?? null;
  }

  /** @returnsUnknown PERMANENT */
  allApplications(): unknown {
    return this.findBoolean(AuthorizationList.ALL_APPLICATIONS_TAG);
  }

  creationDate(): Date | null {
    return this.findTimeMilliseconds(AuthorizationList.CREATION_DATE_TIME_TAG);
  }

  origin(): Origin | null {
    const integer = this.findOptionalInteger(AuthorizationList.ORIGIN_TAG);
    return integer != null ? (fetch(AuthorizationList.ORIGIN_ENUM, integer) as Origin) : null;
  }

  findByTag(tag: number): ASN1Data | null {
    return this.sequence.find((data) => data.tag === tag) ?? null;
  }

  /** @internal */
  private findOptionalIntegerSet(tag: number): number[] | null {
    const value = (this.findByTag(tag)?.value as ASN1Data[] | undefined)?.at(0)?.value as
      ASN1Data[] | undefined;
    return value?.map((asn1Int) => Number((asn1Int.value as BN).toI())) ?? null;
  }

  /** @internal */
  private findOptionalInteger(tag: number): number | null {
    const value = (this.findByTag(tag)?.value as ASN1Data[] | undefined)?.at(0)?.value as
      BN | undefined;
    return value === undefined ? null : Number(value.toI());
  }

  /** @internal */
  private findBoolean(tag: number): unknown {
    return this.findByTag(tag)?.value ?? false;
  }

  /** @internal */
  private findTimeMilliseconds(tag: number): Date | null {
    const value = (this.findByTag(tag)?.value as ASN1Data[] | undefined)?.at(0)?.value as
      BN | undefined;
    return value ? new Date(Number(value.toI() / 1000n) * 1000) : null;
  }
}

AndroidKeyAttestation.AuthorizationList = AuthorizationList;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => AuthorizationList, null, "AndroidKeyAttestation::AuthorizationList"]]);
