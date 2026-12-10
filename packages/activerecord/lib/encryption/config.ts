import { Encryption } from "../namespaces.js";
import { deflateSync, inflateSync } from "zlib";

import { presence } from "@blazetrails/activesupport";
import type { DigestClass } from "@blazetrails/ruby-compat/digest";
import type { Bytes } from "@blazetrails/ruby-compat/fs-adapter";
import { rbModAttrReader, rbModAttrWriter } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";

import { Configuration } from "./errors.js";
import { DerivedSecretKeyProvider } from "./derived-secret-key-provider.js";
import { KeyGenerator } from "./key-generator.js";
import { Scheme, type SchemeOptions } from "./scheme.js";

/** @noRailsEquivalent PERMANENT */
export interface Compressor {
  deflate(data: string | Bytes): Bytes;
  inflate(data: string | Bytes): Bytes;
}

const Zlib: Compressor = {
  deflate(data: string | Bytes): Bytes {
    return deflateSync(data);
  },
  inflate(data: string | Bytes): Bytes {
    return inflateSync(data);
  },
};

export class Config {
  private _primaryKey?: string | string[] | null;
  private _deterministicKey?: string | null;
  private _keyDerivationSalt?: string | null;
  declare storeKeyReferences: boolean;
  declare hashDigestClass: DigestClass;
  declare supportUnencryptedData: boolean;
  declare encryptFixtures: boolean;
  declare validateColumnSize: boolean;
  declare addToFilterParameters: boolean;
  declare excludedFromFilterParameters: string[];
  declare extendQueries: boolean;
  declare previousSchemes: Scheme[];
  declare forcedEncodingForDeterministicEncryption: string;
  declare compressor: Compressor;

  static {
    const attrs = [
      "primaryKey",
      "deterministicKey",
      "storeKeyReferences",
      "keyDerivationSalt",
      "hashDigestClass",
      "supportUnencryptedData",
      "encryptFixtures",
      "validateColumnSize",
      "addToFilterParameters",
      "excludedFromFilterParameters",
      "extendQueries",
      "previousSchemes",
      "forcedEncodingForDeterministicEncryption",
      "compressor",
    ];
    rbModAttrReader(this, ...attrs.filter((id) => !Object.hasOwn(this.prototype, id)));
    rbModAttrWriter(this, ...attrs);
  }

  constructor() {
    this.setDefaults();
  }

  set previous(schemes: SchemeOptions[]) {
    for (const props of schemes) {
      this.addPreviousScheme(props);
    }
  }

  setSupportSha1ForNonDeterministicEncryption(value: boolean): void {
    if (value && this.hasPrimaryKey()) {
      const sha1KeyGenerator = new KeyGenerator({ hashDigestClass: OpenSSL.Digest.SHA1 });
      const sha1KeyProvider = new DerivedSecretKeyProvider(this.primaryKey, {
        keyGenerator: sha1KeyGenerator,
      });
      this.addPreviousScheme({ keyProvider: sha1KeyProvider });
    }
  }

  hasKeyDerivationSalt(): string | null | undefined {
    return presence(this._keyDerivationSalt);
  }

  hasPrimaryKey(): string | string[] | null | undefined {
    return presence(this._primaryKey);
  }

  hasDeterministicKey(): string | null | undefined {
    return presence(this._deterministicKey);
  }

  get keyDerivationSalt(): string {
    const value = this.hasKeyDerivationSalt();
    if (value == null) {
      throw new Configuration(
        "Missing Active Record encryption credential: active_record_encryption.key_derivation_salt",
      );
    }
    return value;
  }

  set keyDerivationSalt(value: string | null | undefined) {
    this._keyDerivationSalt = value;
  }

  get primaryKey(): string | string[] {
    const value = this.hasPrimaryKey();
    if (value == null) {
      throw new Configuration(
        "Missing Active Record encryption credential: active_record_encryption.primary_key",
      );
    }
    return value;
  }

  set primaryKey(value: string | string[] | null | undefined) {
    this._primaryKey = value;
  }

  get deterministicKey(): string {
    const value = this.hasDeterministicKey();
    if (value == null) {
      throw new Configuration(
        "Missing Active Record encryption credential: active_record_encryption.deterministic_key",
      );
    }
    return value;
  }

  set deterministicKey(value: string | null | undefined) {
    this._deterministicKey = value;
  }

  /** @internal */
  private setDefaults(): void {
    this.storeKeyReferences = false;
    this.supportUnencryptedData = false;
    this.encryptFixtures = false;
    this.validateColumnSize = true;
    this.addToFilterParameters = true;
    this.excludedFromFilterParameters = [];
    this.previousSchemes = [];
    this.forcedEncodingForDeterministicEncryption = "UTF-8";
    this.hashDigestClass = OpenSSL.Digest.SHA1;
    this.compressor = Zlib;
    this.extendQueries = false;
  }

  private addPreviousScheme(properties: SchemeOptions): void {
    this.previousSchemes.push(new Scheme(properties));
  }
}

Encryption.Config = Config;
