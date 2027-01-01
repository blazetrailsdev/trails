import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { JWT as JWTSeat } from "./namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { strCount } from "@blazetrails/ruby-compat/string/tr";
import { Base64 } from "./base64.js";
import { Verifier } from "./claims/verifier.js";
import type { Error as ClaimsError } from "./claims.js";
import { MalformedTokenError, TokenError, VerificationError } from "./error.js";
import { JWA } from "./jwa.js";
import { Unsupported } from "./jwa/unsupported.js";
import type { SigningAlgorithm } from "./jwa/signing-algorithm.js";
import { JSON } from "./json.js";
import { ClaimsContext } from "./encoded-token/claims-context.js";

/** @internal */
const DEFAULT_CLAIMS: readonly unknown[] = Object.freeze(["exp"]);

type Algorithms = string | SigningAlgorithm | unknown[] | null;

export class EncodedToken {
  readonly jwt: string;
  private _signatureVerified: boolean;
  private _claimsVerified: boolean;
  private _encodedHeader: string | null;
  private _encodedPayload: string | null;
  private _encodedSignature: string | null;
  private _signature?: Uint8Array;
  private _header?: Record<string, unknown>;
  private _decodedPayload: unknown = null;

  constructor(jwt: string) {
    if (typeof jwt !== "string") throw new ArgumentError("Provided JWT must be a String");

    this.jwt = jwt;
    this._signatureVerified = false;
    this._claimsVerified = false;

    const [encodedHeader, encodedPayload, encodedSignature] = stringSplit(jwt, ".");
    this._encodedHeader = encodedHeader ?? null;
    this._encodedPayload = encodedPayload ?? null;
    this._encodedSignature = encodedSignature ?? null;
  }

  get signature(): Uint8Array {
    return (this._signature ??= Base64.urlDecode(this.encodedSignature || ""));
  }

  get encodedSignature(): string | null {
    return this._encodedSignature;
  }

  get header(): Record<string, unknown> {
    if (this._header === undefined) {
      const decodedHeader = this.parseAndDecode(this._encodedHeader);
      if (!rbObjIsKindOf(decodedHeader, Hash)) {
        throw new MalformedTokenError("Token header not a JSON object");
      }
      this._header = decodedHeader as Record<string, unknown>;
    }
    return this._header;
  }

  get encodedHeader(): string | null {
    return this._encodedHeader;
  }

  get payload(): unknown {
    if (!this._signatureVerified) {
      throw new TokenError("Verify the token signature before accessing the payload");
    }
    if (!this._claimsVerified) {
      throw new TokenError("Verify the token claims before accessing the payload");
    }

    return this.decodedPayload();
  }

  get unverifiedPayload(): unknown {
    return this.decodedPayload();
  }

  get encodedPayload(): string | null {
    return this._encodedPayload;
  }

  set encodedPayload(encodedPayload: string | null) {
    this._encodedPayload = encodedPayload;
    this._decodedPayload = null;
    this._signatureVerified = this._claimsVerified = false;
  }

  get signingInput(): string {
    return [this.encodedHeader, this.encodedPayload].join(".");
  }

  verifyBang({
    signature,
    claims = null,
  }: {
    signature: { algorithm: Algorithms; key?: unknown; keyFinder?: unknown };
    claims?: unknown;
  }): null {
    this.verifySignatureBang(signature);
    if (Array.isArray(claims)) {
      this.verifyClaimsBang(...claims);
    } else {
      this.verifyClaimsBang(claims);
    }
    return null;
  }

  isValid({
    signature,
    claims = null,
  }: {
    signature: { algorithm?: Algorithms; key?: unknown; keyFinder?: unknown };
    claims?: unknown;
  }): boolean {
    return (
      this.isValidSignature(signature) &&
      (Array.isArray(claims) ? this.isValidClaims(...claims) : this.isValidClaims(claims))
    );
  }

  verifySignatureBang({
    algorithm,
    key = null,
    keyFinder = null,
  }: {
    algorithm: Algorithms;
    key?: unknown;
    keyFinder?: unknown;
  }): null {
    if (this.isValidSignature({ algorithm, key, keyFinder })) return null;

    throw new VerificationError("Signature verification failed");
  }

  isValidSignature({
    algorithm = null,
    key = null,
    keyFinder = null,
  }: {
    algorithm?: Algorithms;
    key?: unknown;
    keyFinder?: unknown;
  }): boolean {
    if ((key == null) === (keyFinder == null)) {
      throw new ArgumentError("Provide either key or key_finder, not both or neither");
    }

    this._signatureVerified = false;
    this.validateSegmentCountBang();
    if (keyFinder != null && keyFinder !== false && !this.isAlgorithmAllowed(algorithm)) {
      return false;
    }

    const keys = rbFArray(key != null && key !== false ? key : rbProcCall(keyFinder, this));
    if (keys.some((k) => typeof (k as PromiseLike<unknown> | null)?.then === "function")) {
      Promise.all(keys).catch((e) => warn(`[jwt] key_finder promise rejected: ${e}`));
      throw new ArgumentError("key_finder must return the key, not a Promise");
    }
    const verifiers = JWA.createVerifiers({
      algorithms: algorithm,
      keys,
      preferredAlgorithm: this.header["alg"] as string,
    });

    if (verifiers.length === 0) throw new VerificationError("No algorithm provided");

    const valid = verifiers.some((jwa) =>
      jwa.verify({ data: this.signingInput, signature: this.signature }),
    );
    this._signatureVerified = valid;
    return valid;
  }

  verifyClaimsBang(...options: unknown[]): null {
    try {
      const result = Verifier.verifyBang(new ClaimsContext(this), ...this.claimsOptions(options));
      this._claimsVerified = true;
      return result;
    } catch (e) {
      this._claimsVerified = false;
      throw e;
    }
  }

  claimErrors(...options: unknown[]): InstanceType<typeof ClaimsError>[] {
    return Verifier.errors(new ClaimsContext(this), ...this.claimsOptions(options));
  }

  isValidClaims(...options: unknown[]): boolean {
    const verified = this.claimErrors(...this.claimsOptions(options)).length === 0;
    this._claimsVerified = verified;
    return verified;
  }

  toString(): string {
    return this.jwt;
  }

  /** @internal */
  private validateSegmentCountBang(): void {
    if (strCount(this.jwt, ["."]) > 2) throw new MalformedTokenError("Too many segments");
  }

  /** @internal */
  private isAlgorithmAllowed(algorithms: Algorithms): boolean {
    algorithms = rbFArray(algorithms).map((algorithm) => JWA.resolve(algorithm));

    return (
      algorithms.length === 0 ||
      (algorithms as SigningAlgorithm[]).some(
        (algorithm) =>
          algorithm === Unsupported || algorithm.isValidAlg(this.header["alg"] as string),
      )
    );
  }

  /** @internal */
  private claimsOptions(options: unknown[]): unknown[] {
    if (options[0] == null) return DEFAULT_CLAIMS as unknown[];

    return options;
  }

  /** @internal */
  private decodePayload(): unknown {
    if (this.encodedPayload === "") throw new MalformedTokenError("Encoded payload is empty");

    if (this.isUnencodedPayload()) {
      Verifier.verifyBang(new ClaimsContext(this), { crit: ["b64"] });
      return this.parse(this.encodedPayload as string);
    }

    return this.parseAndDecode(this.encodedPayload);
  }

  /** @internal */
  private isUnencodedPayload(): boolean {
    return this.header["b64"] === false;
  }

  /** @internal */
  private parseAndDecode(segment: string | null): unknown {
    return this.parse(Base64.urlDecode(segment || ""));
  }

  /** @internal */
  private parse(segment: string | Uint8Array): unknown {
    try {
      return JSON.parse(segment);
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;

      throw new MalformedTokenError("Invalid segment encoding");
    }
  }

  /** @internal */
  private decodedPayload(): unknown {
    if (this._decodedPayload == null || this._decodedPayload === false) {
      this._decodedPayload = this.decodePayload();
    }
    return this._decodedPayload;
  }
}

JWTSeat.EncodedToken = EncodedToken;
