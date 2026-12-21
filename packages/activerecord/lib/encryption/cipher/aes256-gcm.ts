import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import type { Bytes } from "@blazetrails/ruby-compat/fs-adapter";
import { sprintf } from "@blazetrails/ruby-compat/kernel-format";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbDefineInspectCustom, rbModName, rbObjId } from "@blazetrails/ruby-compat/object";
import { Cipher, OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { Encryption } from "../../namespaces.js";
import { Decryption, EncryptedContentIntegrity } from "../errors.js";
import { Message } from "../message.js";

const KEY_LENGTH = 32;
const IV_LENGTH = 12;

function toBytes(value: string | Bytes): Bytes {
  return typeof value === "string" ? Buffer.from(value, "latin1") : value;
}

export class Aes256Gcm {
  static readonly CIPHER_TYPE = "aes-256-gcm";
  static keyLength = KEY_LENGTH;
  static ivLength = IV_LENGTH;

  declare private readonly secret: Bytes;
  private readonly deterministic: boolean;

  constructor(secret: string, options?: { deterministic?: boolean }) {
    Object.defineProperty(this, "secret", {
      value: Buffer.from(secret, "base64"),
      writable: false,
      enumerable: false,
      configurable: false,
    });
    this.deterministic = options?.deterministic ?? false;
  }

  encrypt(clearText: string | Bytes): Message {
    clearText = Buffer.from(clearText as Bytes);

    const cipher = new Cipher(Aes256Gcm.CIPHER_TYPE);
    cipher.encrypt();
    cipher.key = this.secret;

    const iv = this.generateIv(cipher, clearText);
    cipher.iv = iv;

    let encryptedData = clearText.length === 0 ? clearText : cipher.update(clearText);
    encryptedData = Buffer.concat([encryptedData, cipher.final()]);

    const message = new Message({ payload: encryptedData });
    message.headers.iv = iv;
    message.headers.authTag = cipher.authTag;
    return message;
  }

  decrypt(encryptedMessage: Message): Bytes {
    try {
      const encryptedData = encryptedMessage.payload;
      const iv = encryptedMessage.headers.iv;
      const authTag = encryptedMessage.headers.authTag;

      if (authTag == null || toBytes(authTag).length !== 16) {
        throw new EncryptedContentIntegrity();
      }

      const cipher = new Cipher(Aes256Gcm.CIPHER_TYPE);

      cipher.decrypt();
      cipher.key = this.secret;
      cipher.iv = toBytes(iv!);

      cipher.authTag = toBytes(authTag);
      cipher.authData = "";

      if (encryptedData === null) throw new NoMethodError("undefined method 'empty?' for nil");
      const decryptedData =
        encryptedData.length === 0 ? toBytes(encryptedData) : cipher.update(toBytes(encryptedData));
      return Buffer.concat([decryptedData, cipher.final()]);
    } catch (e) {
      if (!(
        e instanceof Cipher.CipherError ||
        e instanceof TypeError ||
        e instanceof ArgumentError
      )) {
        throw e;
      }
      throw new Decryption();
    }
  }

  inspect(): string {
    return `#<${rbModName(this.constructor)}:${sprintf("%#016x", rbObjId(this) << 1)}>`;
  }

  /** @internal */
  private generateIv(cipher: Cipher, clearText: Bytes): Bytes {
    if (this.deterministic) {
      return this.generateDeterministicIv(clearText);
    }
    return cipher.randomIv();
  }

  /** @internal */
  private generateDeterministicIv(clearText: Bytes): Bytes {
    return OpenSSL.HMAC.digest(OpenSSL.Digest.SHA256.new(), this.secret, clearText).subarray(
      0,
      Encryption.cipher.ivLength(),
    );
  }
}

rbDefineInspectCustom(Aes256Gcm);
