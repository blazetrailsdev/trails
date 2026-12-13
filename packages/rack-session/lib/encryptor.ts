import { Utils } from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { OpenSSL, type Cipher } from "@blazetrails/ruby-compat/openssl";
import { Range } from "@blazetrails/ruby-compat/range";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { b } from "@blazetrails/ruby-compat/string/b";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { byteslice } from "@blazetrails/ruby-compat/string/byte-methods";
import { rbStrPlus } from "@blazetrails/ruby-compat/string/method-table";
import { pack, unpack } from "@blazetrails/ruby-compat/array";
import { sliceBang } from "@blazetrails/ruby-compat/string/slice";
import { strlen } from "@blazetrails/ruby-compat/string/support";
import { trTrans } from "@blazetrails/ruby-compat/string/tr";

export interface EncryptorOptions {
  mode?: string | null;
  serializeJson?: boolean;
  padSize?: unknown;
  purpose?: string | false | null;
}

interface SerializableHost {
  /** @internal */
  _options: Omit<Required<EncryptorOptions>, "mode">;
  /** @internal */
  _serializer?: typeof JSON | typeof Marshal;
  serializer(): typeof JSON | typeof Marshal;
}

type EncryptorVersion = InstanceType<typeof Encryptor.V1 | typeof Encryptor.V2>;

export class Encryptor {
  static readonly Error = class Error extends StandardError {};

  static readonly InvalidSignature = class InvalidSignature extends Encryptor.Error {};

  static readonly InvalidMessage = class InvalidMessage extends Encryptor.Error {};

  static readonly Serializable = {
    /** @internal */
    serializePayload(this: SerializableHost, message: unknown): Uint8Array {
      const serializedData = this.serializer().dump(message);

      if (this._options.padSize == null) {
        return rbStrPlus(pack([0], "v"), b(serializedData)) as Uint8Array;
      }

      const padSize = this._options.padSize as number;
      const size =
        typeof serializedData === "string" ? strlen(serializedData) : serializedData.length;
      const paddingBytes = padSize - ((2 + size) % padSize);
      const paddingData = SecureRandom.randomBytes(paddingBytes);

      return rbStrPlus(
        rbStrPlus(pack([paddingBytes], "v"), paddingData) as Uint8Array,
        b(serializedData),
      ) as Uint8Array;
    },

    /** @internal */
    deserializedMessage(this: SerializableHost, data: Uint8Array): unknown {
      const [paddingBytes] = unpack(data, "v") as number[];

      const serializedData = byteslice(data, 2 + paddingBytes, data.length);
      return this.serializer().load(serializedData!);
    },

    /** @internal */
    serializer(this: SerializableHost): typeof JSON | typeof Marshal {
      return (this._serializer ??= this._options.serializeJson ? JSON : Marshal);
    },
  };

  static readonly V1 = class V1 {
    /** @internal */
    _options: SerializableHost["_options"];
    /** @internal */
    _hmacSecret: Uint8Array;
    /** @internal */
    _cipherSecret: Uint8Array;

    /** @internal */
    declare serializePayload: Included<typeof Encryptor.Serializable>["serializePayload"];
    /** @internal */
    declare deserializedMessage: Included<typeof Encryptor.Serializable>["deserializedMessage"];
    /** @internal */
    declare serializer: Included<typeof Encryptor.Serializable>["serializer"];

    constructor(secret: unknown, opts: EncryptorOptions = {}) {
      if (!(typeof secret === "string" || secret instanceof Uint8Array)) {
        throw new ArgumentError("secret must be a String");
      }
      const bytesize = b(secret).length;
      if (!(bytesize >= 64)) {
        throw new ArgumentError(`invalid secret: ${bytesize}, must be >=64`);
      }

      switch (true) {
        case opts.padSize == null:
          break;
        case Number.isInteger(opts.padSize):
          if (!new Range(2, 4096).isInclude(opts.padSize as number)) {
            throw new ArgumentError(`invalid pad_size: ${opts.padSize}`);
          }
          break;
        default:
          throw new ArgumentError(
            `invalid pad_size: ${rbObjAsString(opts.padSize)}; must be Integer or nil`,
          );
      }

      this._options = Object.assign({ serializeJson: false, padSize: 32, purpose: null }, opts);

      this._hmacSecret = b(secret);
      [this._cipherSecret, this._hmacSecret] = sliceBang(this._hmacSecret, 0, 32) as [
        Uint8Array,
        Uint8Array,
      ];
    }

    decrypt(base64Data: string): unknown {
      try {
        let data: Uint8Array = Base64.urlsafeDecode64(base64Data);

        let signature: Uint8Array | null = null;
        [signature, data] = sliceBang(data, new Range(-32, -1));

        this.verifyAuthenticityBang(data, signature);

        let version: Uint8Array | null = null;
        [version, data] = sliceBang(data, 0, 1);
        if (!rbEqual(version, b("\x01"))) throw new Encryptor.InvalidMessage("wrong version");

        let messageSecret: Uint8Array | null = null;
        [messageSecret, data] = sliceBang(data, 0, 32);
        let cipherIv: Uint8Array | null = null;
        [cipherIv, data] = sliceBang(data, 0, 16);

        const cipher = this.newCipher();
        cipher.decrypt();

        this.setCipherKey(cipher, this.cipherSecretFromMessageSecret(messageSecret!));

        cipher.iv = cipherIv!;
        data = rbStrPlus(cipher.update(data), cipher.final()) as Uint8Array;

        return this.deserializedMessage(data);
      } catch (e) {
        if (e instanceof ArgumentError) throw new Encryptor.InvalidSignature("Message invalid");
        throw e;
      }
    }

    encrypt(message: unknown): string {
      const version = "\x01";

      const serializedPayload = this.serializePayload(message);
      const [messageSecret, cipherSecret] = this.newMessageAndCipherSecret();

      const cipher = this.newCipher();
      cipher.encrypt();

      this.setCipherKey(cipher, cipherSecret);

      const cipherIv = cipher.randomIv();

      const encryptedData = rbStrPlus(cipher.update(serializedPayload), cipher.final());

      let data: string | Uint8Array = new Uint8Array(0);
      data = rbStrPlus(data, version);
      data = rbStrPlus(data as Uint8Array, messageSecret);
      data = rbStrPlus(data as Uint8Array, cipherIv);
      data = rbStrPlus(data as Uint8Array, encryptedData);
      data = rbStrPlus(data as Uint8Array, this.computeSignature(data as Uint8Array));

      return Base64.urlsafeEncode64(data);
    }

    /** @internal */
    newCipher(): Cipher {
      return new OpenSSL.Cipher("aes-256-ctr");
    }

    /** @internal */
    newMessageAndCipherSecret(): [Uint8Array, Uint8Array] {
      const messageSecret = SecureRandom.randomBytes(32);

      return [messageSecret, this.cipherSecretFromMessageSecret(messageSecret)];
    }

    /** @internal */
    cipherSecretFromMessageSecret(messageSecret: Uint8Array): Uint8Array {
      return OpenSSL.HMAC.digest(OpenSSL.Digest.new("SHA256"), this._cipherSecret, messageSecret);
    }

    /** @internal */
    setCipherKey(cipher: Cipher, key: Uint8Array): void {
      cipher.key = key;
    }

    /** @internal */
    computeSignature(data: Uint8Array): Uint8Array {
      let signingData: string | Uint8Array = data;
      if (this._options.purpose != null && this._options.purpose !== false) {
        signingData = rbStrPlus(signingData, this._options.purpose);
      }

      return OpenSSL.HMAC.digest(OpenSSL.Digest.new("SHA256"), this._hmacSecret, signingData);
    }

    /** @internal */
    verifyAuthenticityBang(data: Uint8Array | null, signature: Uint8Array | null): void {
      if (data == null || signature == null)
        throw new Encryptor.InvalidMessage("Message is invalid");

      if (!Utils.secureCompare(signature, this.computeSignature(data))) {
        throw new Encryptor.InvalidSignature("HMAC is invalid");
      }
    }
  };

  static readonly V2 = class V2 {
    /** @internal */
    _options: SerializableHost["_options"];
    /** @internal */
    _cipherSecret: Uint8Array;

    /** @internal */
    declare serializePayload: Included<typeof Encryptor.Serializable>["serializePayload"];
    /** @internal */
    declare deserializedMessage: Included<typeof Encryptor.Serializable>["deserializedMessage"];
    /** @internal */
    declare serializer: Included<typeof Encryptor.Serializable>["serializer"];

    constructor(secret: unknown, opts: EncryptorOptions = {}) {
      if (!(typeof secret === "string" || secret instanceof Uint8Array)) {
        throw new ArgumentError("secret must be a String");
      }

      const bytesize = b(secret).length;
      if (!(bytesize >= 32)) {
        throw new ArgumentError(`invalid secret: it's ${bytesize}-byte long, must be >=32`);
      }

      switch (true) {
        case opts.padSize == null:
          break;
        case Number.isInteger(opts.padSize):
          if (!new Range(2, 4096).isInclude(opts.padSize as number)) {
            throw new ArgumentError(`invalid pad_size: ${opts.padSize}`);
          }
          break;
        default:
          throw new ArgumentError(
            `invalid pad_size: ${rbObjAsString(opts.padSize)}; must be Integer or nil`,
          );
      }

      this._options = Object.assign({ serializeJson: false, padSize: 32, purpose: null }, opts);

      [this._cipherSecret] = sliceBang(b(secret), 0, 32) as [Uint8Array, Uint8Array];
    }

    decrypt(base64Data: string): unknown {
      try {
        let data: Uint8Array = Base64.strictDecode64(base64Data);
        if (data.length <= 61) {
          throw new Encryptor.InvalidMessage("invalid message");
        }

        const version = data[0];
        if (version !== 2) throw new Encryptor.InvalidMessage("invalid message");

        let ciphertext: Uint8Array | null = null;
        [ciphertext, data] = sliceBang(data, new Range(61, -1));
        let authTag: Uint8Array | null = null;
        [authTag, data] = sliceBang(data, 45, 16);
        let cipherIv: Uint8Array | null = null;
        [cipherIv, data] = sliceBang(data, 33, 12);

        const cipher = this.newCipher();
        cipher.decrypt();
        const salt = data.slice(1, 1 + 32);
        this.setCipherKey(cipher, this.messageSecretFromSalt(salt));
        cipher.iv = cipherIv!;
        cipher.authTag = authTag!;
        const purpose = this._options.purpose;
        cipher.authData = purpose != null && purpose !== false ? rbStrPlus(data, purpose) : data;

        const plaintext = rbStrPlus(cipher.update(ciphertext!), cipher.final()) as Uint8Array;

        return this.deserializedMessage(plaintext);
      } catch (e) {
        if (e instanceof ArgumentError || e instanceof OpenSSL.Cipher.CipherError) {
          throw new Encryptor.InvalidSignature("invalid message");
        }
        throw e;
      }
    }

    encrypt(message: unknown): string {
      const version = "\x02";

      const serializedPayload = this.serializePayload(message);

      const cipher = this.newCipher();
      cipher.encrypt();
      const [salt, messageSecret] = this.newSaltAndMessageSecret();
      this.setCipherKey(cipher, messageSecret);
      cipher.ivLen = 12;
      const cipherIv = cipher.randomIv();

      let data: string | Uint8Array = new Uint8Array(0);
      data = rbStrPlus(data, version);
      data = rbStrPlus(data as Uint8Array, salt);

      const purpose = this._options.purpose;
      cipher.authData =
        purpose != null && purpose !== false ? rbStrPlus(data as Uint8Array, purpose) : data;
      const encryptedData = rbStrPlus(cipher.update(serializedPayload), cipher.final());

      data = rbStrPlus(data as Uint8Array, cipherIv);
      data = rbStrPlus(data as Uint8Array, this.authTagFrom(cipher));
      data = rbStrPlus(data as Uint8Array, encryptedData);

      return Base64.strictEncode64(data);
    }

    /** @internal */
    newCipher(): Cipher {
      return new OpenSSL.Cipher("aes-256-gcm");
    }

    /** @internal */
    newSaltAndMessageSecret(): [Uint8Array, Uint8Array] {
      const salt = SecureRandom.randomBytes(32);

      return [salt, this.messageSecretFromSalt(salt)];
    }

    /** @internal */
    messageSecretFromSalt(salt: Uint8Array): Uint8Array {
      return OpenSSL.HMAC.digest(OpenSSL.Digest.new("SHA256"), this._cipherSecret, salt);
    }

    /** @internal */
    setCipherKey(cipher: Cipher, key: Uint8Array): void {
      cipher.key = key;
    }

    /** @internal */
    authTagFrom(cipher: Cipher): Uint8Array {
      return cipher.authTag;
    }
  };

  static {
    include(Encryptor.V1, Encryptor.Serializable);
    include(Encryptor.V2, Encryptor.Serializable);
  }

  private _mode: string;
  /** @internal */
  private v1!: InstanceType<typeof Encryptor.V1>;
  /** @internal */
  private v2!: InstanceType<typeof Encryptor.V2>;

  constructor(secret: unknown, opts: EncryptorOptions = {}) {
    opts = { ...opts };

    this._mode = opts.mode ?? "guess-version";
    delete opts.mode;
    switch (this._mode) {
      case "v1":
        this.v1 = new Encryptor.V1(secret, opts);
        break;
      case "v2":
        this.v2 = new Encryptor.V2(secret, opts);
        break;
      default:
        this.v1 = new Encryptor.V1(secret, opts);
        this.v2 = new Encryptor.V2(secret, opts);
    }
  }

  decrypt(base64Data: string): unknown {
    let decryptor: EncryptorVersion;
    switch (this._mode) {
      case "v2":
        decryptor = this.v2;
        break;
      case "v1":
        decryptor = this.v1;
        break;
      default:
        decryptor = this.guessDecryptor(base64Data);
    }

    return decryptor.decrypt(base64Data);
  }

  encrypt(message: unknown): string {
    let encryptor: EncryptorVersion;
    switch (this._mode) {
      case "v1":
        encryptor = this.v1;
        break;
      default:
        encryptor = this.v2;
    }

    return encryptor.encrypt(message);
  }

  /** @internal */
  private guessDecryptor(base64Data: string | null): EncryptorVersion {
    try {
      if (base64Data == null || b(base64Data).length < 4) {
        throw new Encryptor.InvalidMessage("invalid message");
      }

      let firstEncoded4Bytes = base64Data.slice(0, 4);
      firstEncoded4Bytes = trTrans(firstEncoded4Bytes, "-_", "+/", false);
      const firstDecoded3Bytes = Base64.strictDecode64(firstEncoded4Bytes);

      const version = firstDecoded3Bytes[0];
      switch (version) {
        case 2:
          return this.v2;
        case 1:
          return this.v1;
        default:
          throw new Encryptor.InvalidMessage("invalid message");
      }
    } catch (e) {
      if (e instanceof ArgumentError) throw new Encryptor.InvalidMessage("invalid message");
      throw e;
    }
  }
}
