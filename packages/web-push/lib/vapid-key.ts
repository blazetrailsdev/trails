import { WebPush as WebPushSeat } from "./namespaces.js";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { rbModName, rbObjId } from "@blazetrails/ruby-compat/object";
import { WebPush } from "./web-push.js";

type EC = InstanceType<typeof OpenSSL.PKey.EC>;
type Point = InstanceType<typeof OpenSSL.PKey.EC.Point>;
type BN = InstanceType<typeof OpenSSL.BN>;

export class VapidKey {
  static fromKeys(publicKey: string, privateKey: string): VapidKey {
    const key = new this();
    key.setKeysBang(publicKey, privateKey);
    return key;
  }

  static fromPem(pem: string): VapidKey {
    return new this(OpenSSL.PKey.read(pem));
  }

  curve: EC;

  constructor(pkey: EC | null = null) {
    this.curve = pkey!;
    if (this.curve == null) this.curve = OpenSSL.PKey.EC.generate("prime256v1");
  }

  get publicKey(): string {
    return this.encode64(this.curve.publicKey!.toBn().toS(2));
  }

  publicKeyForPushHeader(): string {
    return this.trimEncode64(this.curve.publicKey!.toBn().toS(2));
  }

  get privateKey(): string {
    return this.encode64(this.curve.privateKey!.toS(2));
  }

  set publicKey(key: string) {
    this.setKeysBang(key, null);
  }

  set privateKey(key: string) {
    this.setKeysBang(null, key);
  }

  setKeysBang(
    publicKey: string | Point | null = null,
    privateKey: string | BN | null = null,
  ): void {
    if (publicKey == null) {
      publicKey = this.curve.publicKey!;
    } else {
      publicKey = new OpenSSL.PKey.EC.Point(this.group(), this.toBigNum(publicKey as string));
    }

    if (privateKey == null) {
      privateKey = this.curve.privateKey!;
    } else {
      privateKey = this.toBigNum(privateKey as string);
    }

    const asn1 = new OpenSSL.ASN1.Sequence([
      new OpenSSL.ASN1.Integer(1),
      new OpenSSL.ASN1.OctetString(privateKey.toS(2)),
      new OpenSSL.ASN1.ObjectId("prime256v1", 0, "EXPLICIT"),
      new OpenSSL.ASN1.BitString(publicKey.toOctetString("uncompressed"), 1, "EXPLICIT"),
    ]);

    const der = asn1.toDer();

    this.curve = new OpenSSL.PKey.EC(der);
  }

  curveName(): string {
    return this.group().curveName;
  }

  group(): InstanceType<typeof OpenSSL.PKey.EC.Group> {
    return this.curve.group;
  }

  toH(): { publicKey: string; privateKey: string } {
    return { publicKey: this.publicKey, privateKey: this.privateKey };
  }

  toHash(): { publicKey: string; privateKey: string } {
    return this.toH();
  }

  toPem(): string {
    return this.privateKeyToPem() + this.publicKeyToPem();
  }

  privateKeyToPem(): string {
    return this.curve.toPem();
  }

  publicKeyToPem(): string {
    return this.curve.publicToPem();
  }

  inspect(): string {
    return `#<${rbModName(this.constructor)}:${rbObjId(this).toString(16)} ${Object.entries(
      this.toH(),
    )
      .map(([k, v]) => `:${k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}=${v}`)
      .join(" ")}>`;
  }

  /** @internal */
  private toBigNum(key: string): BN {
    return new OpenSSL.BN(WebPush.decode64(key), 2);
  }

  /** @internal */
  private encode64(bin: Uint8Array): string {
    return WebPush.encode64(bin);
  }

  /** @internal */
  private trimEncode64(bin: Uint8Array): string {
    return this.encode64(bin).replaceAll("=", "");
  }
}

WebPushSeat.VapidKey = VapidKey;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => VapidKey, null, "WebPush::VapidKey"]]);
