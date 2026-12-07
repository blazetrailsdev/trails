import { JWT as JWTSeat } from "./namespaces.js";
import { Base64 } from "./base64.js";
import { Verifier } from "./claims/verifier.js";
import type { Error as ClaimsError } from "./claims.js";
import { EncodeError } from "./error.js";
import { JWA } from "./jwa.js";
import { JSON } from "./json.js";

export class Token {
  readonly header: Record<string, unknown>;
  readonly payload: unknown;
  private _signature?: Uint8Array | string;
  private _encodedSignature?: string;
  private _encodedHeader?: string;
  private _encodedPayload?: string;
  private _signingInput?: string;
  private _jwt?: string;
  private _detachedPayload = false;

  constructor({
    payload,
    header = {},
  }: {
    payload: unknown;
    header?: Record<string, unknown> | null;
  }) {
    this.header = header == null ? (header as never) : Object.fromEntries(Object.entries(header));
    this.payload = payload;
  }

  signature(): Uint8Array | string {
    return (this._signature ??= Base64.urlDecode(this.encodedSignature() || ""));
  }

  encodedSignature(): string {
    return (this._encodedSignature ??= Base64.urlEncode(this.signature()));
  }

  encodedHeader(): string {
    return (this._encodedHeader ??= Base64.urlEncode(JSON.generate(this.header)));
  }

  encodedPayload(): string {
    return (this._encodedPayload ??= Base64.urlEncode(JSON.generate(this.payload)));
  }

  signingInput(): string {
    return (this._signingInput ??= [this.encodedHeader(), this.encodedPayload()].join("."));
  }

  jwt(): string {
    if (this._jwt === undefined) {
      if (this._signature == null) throw new EncodeError("Token is not signed");
      this._jwt = [
        this.encodedHeader(),
        this._detachedPayload ? "" : this.encodedPayload(),
        this.encodedSignature(),
      ].join(".");
    }
    return this._jwt;
  }

  detachPayloadBang(): null {
    this._detachedPayload = true;
    this._jwt = undefined;

    return null;
  }

  signBang({
    key,
    algorithm,
  }: {
    key: unknown;
    algorithm: Parameters<typeof JWA.createSigner>[0]["algorithm"];
  }): null {
    if (this._signature != null) throw new EncodeError("Token already signed");

    const signer = JWA.createSigner({ algorithm, key });
    for (const [k, v] of Object.entries(signer.jwa.header())) {
      if (!Object.hasOwn(this.header, k)) this.header[k] = v;
    }
    this._signature = signer.sign({ data: this.signingInput() });

    return null;
  }

  verifyClaimsBang(...options: unknown[]): null {
    return Verifier.verifyBang(this, ...options);
  }

  claimErrors(...options: unknown[]): InstanceType<typeof ClaimsError>[] {
    return Verifier.errors(this, ...options);
  }

  isValidClaims(...options: unknown[]): boolean {
    return this.claimErrors(...options).length === 0;
  }

  toString(): string {
    return this.jwt();
  }
}

JWTSeat.Token = Token;
