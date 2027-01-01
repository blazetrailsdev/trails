import "../constants.message-verifier.generated.js";
import { Time } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { binaryBytes, binaryString } from "@blazetrails/ruby-compat/io";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";

export class InvalidSignature extends StandardError {}

export class MessageVerifier {
  static readonly InvalidSignature: typeof InvalidSignature = InvalidSignature;

  static readonly DEFAULT_VERSION = "v1";

  static header(
    signature: string,
    timestamp: Time,
    version: string = MessageVerifier.DEFAULT_VERSION,
  ): string {
    if (!(timestamp instanceof Time)) {
      throw new ArgumentError("timestamp should be an instance of Time");
    }
    if (typeof signature !== "string") throw new ArgumentError("signature should be a string");
    return `t=${timestamp.toI()},${version}=${signature}`;
  }

  /** @internal */
  private _secret: string;
  /** @internal */
  private _version: string;

  constructor({
    secret,
    version = MessageVerifier.DEFAULT_VERSION,
  }: {
    secret: string | false | null;
    version?: string | null;
  }) {
    this._secret = secret as string;
    this._version = version ?? MessageVerifier.DEFAULT_VERSION;

    if (typeof this._secret !== "string") throw new ArgumentError("secret should be a string");
    if (this._secret === "") throw new ArgumentError("secret should not be empty");
    if (typeof this._version !== "string") throw new ArgumentError("version should be a string");
  }

  generate(payload: string | Uint8Array, timestamp: Time): string {
    if (!(timestamp instanceof Time)) {
      throw new ArgumentError("timestamp should be an instance of Time");
    }
    if (typeof payload !== "string" && !(payload instanceof Uint8Array)) {
      throw new ArgumentError("payload should be a string");
    }

    return OpenSSL.HMAC.hexdigest(
      OpenSSL.Digest.new("sha256"),
      this._secret,
      typeof payload === "string"
        ? `${timestamp.toI()}.${payload}`
        : binaryBytes(`${timestamp.toI()}.${binaryString(payload)}`),
    );
  }

  header(signature: string, timestamp: Time): string {
    return (this.constructor as typeof MessageVerifier).header(signature, timestamp, this._version);
  }

  verify(
    payload: string | Uint8Array,
    header: string,
    { tolerance = null }: { tolerance?: number | null } = {},
  ): true {
    let timestamp: Time;
    let signatures: string[];
    try {
      [timestamp, signatures] = this.getTimestampAndSignatures(header);
    } catch (error) {
      if (error instanceof Exception && !(error instanceof StandardError)) throw error;
      throw new InvalidSignature("Unable to extract timestamp and signatures from header");
    }

    if (signatures.length === 0) {
      throw new InvalidSignature(`No signatures found with expected version ${this._version}`);
    }

    const expectedSig = this.generate(payload, timestamp);
    if (!signatures.some((s) => this.secureCompare(expectedSig, s))) {
      throw new InvalidSignature("No signatures found matching the expected signature for payload");
    }

    if (tolerance != null && timestamp.lessThan(Time.now().minus(tolerance))) {
      throw new InvalidSignature(
        `Timestamp outside the tolerance zone (${rbObjAsString(Time.at(timestamp))})`,
      );
    }

    return true;
  }

  /** @internal */
  private getTimestampAndSignatures(header: string): [timestamp: Time, signatures: string[]] {
    const listItems = stringSplit(header, /,\s*/).map((i) => stringSplit(i, "=", 2));
    const timestamp = kernelInteger(listItems.filter((i) => i[0] === "t")[0][1]);
    const signatures = listItems.filter((i) => i[0] === this._version).map((i) => i[1]);
    return [Time.at(timestamp), signatures];
  }

  /** @internal */
  private fixedLengthSecureCompare(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) throw new ArgumentError("string length mismatch.");
    const l = [...a];
    let res = 0;
    for (const byte of b) res |= byte ^ l.shift()!;
    return res === 0;
  }

  /** @internal */
  private secureCompare(a: string, b: string): boolean {
    return (
      this.fixedLengthSecureCompare(Digest.SHA256.digest(a), Digest.SHA256.digest(b)) && a === b
    );
  }
}
