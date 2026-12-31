import { CBOR } from "@blazetrails/cbor";
import { unpack } from "@blazetrails/ruby-compat/array";
import { EOFError } from "@blazetrails/ruby-compat/eof-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { concat, Record, uint, type Read } from "@blazetrails/tpm-key-attestation/bin-data";
import { COSE } from "../cose.js";
import { Error } from "../error.js";
import { WebAuthn } from "../namespaces.js";

export class AttestedCredentialDataFormatError extends Error {}

const AAGUID_LENGTH = 16;
const ZEROED_AAGUID = new Uint8Array(AAGUID_LENGTH);

const ID_LENGTH_LENGTH = 2;

export class Credential extends Struct.new("id", "publicKey", "algorithm") {
  declare id: Uint8Array;
  declare publicKey: Uint8Array;
  declare algorithm: string;

  constructor({
    id,
    publicKey,
    algorithm = null,
  }: {
    id: Uint8Array;
    publicKey: Uint8Array;
    algorithm?: string | null;
  }) {
    super(id, publicKey, algorithm);
  }

  publicKeyObject(): InstanceType<typeof OpenSSL.PKey.PKey> {
    return COSE.Key.deserialize(this.publicKey).toPkey();
  }
}

export class AttestedCredentialData extends Record {
  static readonly AAGUID_LENGTH = AAGUID_LENGTH;
  static readonly ZEROED_AAGUID = ZEROED_AAGUID;
  static readonly ID_LENGTH_LENGTH = ID_LENGTH_LENGTH;
  static readonly Credential = Credential;

  rawAaguid: Uint8Array = new Uint8Array(AAGUID_LENGTH);
  idLength = 0;
  id: Uint8Array = new Uint8Array(0);
  trailingBytes: Uint8Array = new Uint8Array(0);
  private _credential?: Credential;
  private _coseKey?: ReturnType<typeof COSE.Key.deserialize>;
  private _publicKeyLength?: number;

  static deserialize(data: Uint8Array): AttestedCredentialData {
    try {
      return this.read(data);
    } catch (e) {
      if (e instanceof EOFError)
        throw new AttestedCredentialDataFormatError(undefined, { cause: e });
      throw e;
    }
  }

  /** @internal */
  override doRead(io: Read): void {
    this.rawAaguid = io.readbytes(AAGUID_LENGTH);
    this.idLength = io.readUint(ID_LENGTH_LENGTH);
    this.id = io.readbytes(this.idLength);
    this.trailingBytes = io.readAll();
  }

  /** @internal */
  override toBinaryS(): Uint8Array {
    return concat(
      this.rawAaguid,
      uint(this.idLength, ID_LENGTH_LENGTH),
      this.id,
      this.trailingBytes,
    );
  }

  isValid(): boolean {
    return this.isValidCredentialPublicKey();
  }

  aaguid(): string {
    return unpack(this.rawAaguid, "H8H4H4H4H12").join("-");
  }

  credential(): Credential | null {
    if (this._credential === undefined && this.isValid()) {
      this._credential = new Credential({
        id: this.id,
        publicKey: this.publicKey(),
        algorithm: this.algorithm(),
      });
    }
    return this._credential ?? null;
  }

  length(): number | null {
    if (this.isValid()) {
      return AAGUID_LENGTH + ID_LENGTH_LENGTH + this.idLength + this.publicKeyLength();
    }
    return null;
  }

  /** @internal */
  private algorithm(): string {
    return COSE.Algorithm.find(this.coseKey().alg)!.name;
  }

  /** @internal */
  private isValidCredentialPublicKey(): boolean {
    return this.coseKey().alg != null && (this.coseKey().alg as unknown) !== false;
  }

  /** @internal */
  private coseKey(): ReturnType<typeof COSE.Key.deserialize> {
    return (this._coseKey ??= COSE.Key.deserialize(this.publicKey()));
  }

  /** @internal */
  private publicKey(): Uint8Array {
    return this.trailingBytes.slice(0, this.publicKeyLength());
  }

  /** @internal */
  private publicKeyLength(): number {
    return (this._publicKeyLength ??= CBOR.encode(
      new CBOR.Unpacker(new StringIO(this.trailingBytes)).each().next().value,
    ).length);
  }
}

WebAuthn.AttestedCredentialDataFormatError = AttestedCredentialDataFormatError;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => AttestedCredentialDataFormatError, null, "WebAuthn::AttestedCredentialDataFormatError"],
  [() => AttestedCredentialData, null, "WebAuthn::AuthenticatorData::AttestedCredentialData"],
  [() => Credential, null, "WebAuthn::AuthenticatorData::AttestedCredentialData::Credential"],
]);
