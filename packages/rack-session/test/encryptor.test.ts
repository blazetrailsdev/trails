import {
  ArgumentError,
  Base64,
  JSON,
  Marshal,
  OpenSSL,
  SecureRandom,
  TypeError,
  unpack,
  type Cipher,
} from "@blazetrails/ruby-compat";
import { beforeEach, describe, expect, it } from "vitest";

import { Encryptor, type EncryptorOptions } from "../lib/index.js";

const toHash = (value: unknown): unknown =>
  value instanceof Map ? Object.fromEntries(value) : value;

type EncryptorClass = typeof Encryptor.V1 | typeof Encryptor.V2;

describe("Rack::Session::Encryptor", () => {
  let secret: Uint8Array;

  beforeEach(() => {
    secret = SecureRandom.randomBytes(64);
  });

  const allVersionsTests = (encryptorClass: EncryptorClass, defaultOpts: EncryptorOptions) => {
    const newEncryptor = (key: unknown, opts: EncryptorOptions = {}) =>
      new encryptorClass(key, { ...defaultOpts, ...opts });

    describe("encryptor", () => {
      it("initialize does not destroy key string", () => {
        newEncryptor(secret);

        expect(secret.length).toBe(64);
      });

      it("initialize raises ArgumentError on invalid key", () => {
        expect(() => newEncryptor(["foo"])).toThrow(ArgumentError);
      });

      it("initialize raises ArgumentError on short key", () => {
        expect(() => newEncryptor("key")).toThrow(ArgumentError);
      });

      it("decrypts an encrypted message", () => {
        const encryptor = newEncryptor(secret);

        const message = encryptor.encrypt({ foo: "bar" });

        expect(toHash(encryptor.decrypt(message))).toEqual({ foo: "bar" });
      });

      it("decrypt raises InvalidSignature for tampered messages", () => {
        const encryptor = newEncryptor(secret);

        const message = encryptor.encrypt({ foo: "bar" });

        const m = Base64.urlsafeDecode64(message);
        const tamperedMessage = Base64.urlsafeEncode64(
          Uint8Array.of(...m.slice(0, m.length - 1), m[m.length - 1] ^ 1),
        );

        expect(() => encryptor.decrypt(tamperedMessage)).toThrow(Encryptor.InvalidSignature);
      });

      it("decrypts an encrypted message with purpose", () => {
        const encryptor = newEncryptor(secret, { purpose: "testing" });

        const message = encryptor.encrypt({ foo: "bar" });

        expect(toHash(encryptor.decrypt(message))).toEqual({ foo: "bar" });
      });

      it("decrypts an encrypted message with UTF-8 data", () => {
        const encryptor = newEncryptor(secret);

        const encryptedMessage = encryptor.encrypt({ foo: "bar 😀" });
        const decryptedMessage = encryptor.decrypt(encryptedMessage);

        expect(toHash(decryptedMessage)).toEqual({ foo: "bar 😀" });
      });

      it("decrypts raises InvalidSignature without purpose", () => {
        const encryptor = newEncryptor(secret, { purpose: "testing" });
        const otherEncryptor = newEncryptor(secret);

        const message = otherEncryptor.encrypt({ foo: "bar" });

        expect(() => encryptor.decrypt(message)).toThrow(Encryptor.InvalidSignature);
      });

      it("decrypts raises InvalidSignature with different purpose", () => {
        const encryptor = newEncryptor(secret, { purpose: "testing" });
        const otherEncryptor = newEncryptor(secret, { purpose: "other" });

        const message = otherEncryptor.encrypt({ foo: "bar" });

        expect(() => encryptor.decrypt(message)).toThrow(Encryptor.InvalidSignature);
      });

      it("initialize raises ArgumentError on invalid pad_size", () => {
        expect(() => newEncryptor(secret, { padSize: "bar" })).toThrow(ArgumentError);
      });

      it("initialize raises ArgumentError on to short pad_size", () => {
        expect(() => newEncryptor(secret, { padSize: 1 })).toThrow(ArgumentError);
      });

      it("initialize raises ArgumentError on to long pad_size", () => {
        expect(() => newEncryptor(secret, { padSize: 8023 })).toThrow(ArgumentError);
      });

      it("decrypts an encrypted message without pad_size", () => {
        const encryptor = newEncryptor(secret, { purpose: "testing", padSize: null });

        const message = encryptor.encrypt({ foo: "bar" });

        expect(toHash(encryptor.decrypt(message))).toEqual({ foo: "bar" });
      });

      it("encryptor with pad_size increases message size", () => {
        const noPadEncryptor = newEncryptor(secret, { purpose: "testing", padSize: null });
        const padEncryptor = newEncryptor(secret, { purpose: "testing", padSize: 64 });

        const messageWithout = Base64.urlsafeDecode64(noPadEncryptor.encrypt(""));
        const messageWith = Base64.urlsafeDecode64(padEncryptor.encrypt(""));
        const messageSizeDiff = messageWith.length - messageWithout.length;

        expect(messageWith.length).toBeGreaterThan(messageWithout.length);
        const serializer = defaultOpts.serializeJson ? JSON : Marshal;
        expect(messageSizeDiff).toBe(64 - serializer.dump("").length - 2);
      });
    });
  };

  describe("V1", () => {
    const newEncryptor = (key: unknown, opts: EncryptorOptions = {}) => new Encryptor.V1(key, opts);

    allVersionsTests(Encryptor.V1, { serializeJson: false });
    allVersionsTests(Encryptor.V1, { serializeJson: true });

    it("encryptor with pad_size has message payload size to multiple of pad_size", () => {
      const encryptor = newEncryptor(secret, { purpose: "testing", padSize: 24 });
      const message = encryptor.encrypt({ foo: "bar".repeat(4) });

      const decodedMessage = Base64.urlsafeDecode64(message);

      const encryptedPayload = decodedMessage.slice(1 + 32 + 16, -32);

      expect(encryptedPayload.length % 24).toBe(0);
    });

    it("uses a secret cipher key for encryption and decryption", () => {
      const cipher = new OpenSSL.Cipher("aes-256-ctr");
      const encryptor = newEncryptor(secret);

      const message = encryptor.encrypt({ foo: "bar" });
      const rawMessage = Base64.urlsafeDecode64(message);

      const key = rawMessage.slice(1, 33);
      const iv = rawMessage.slice(33, 49);

      cipher.decrypt();
      cipher.key = key;
      cipher.iv = iv;

      const data =
        Buffer.from(cipher.update(rawMessage.slice(49))).toString("latin1") +
        Buffer.from(cipher.final()).toString("latin1");

      const [paddingBytes] = unpack(data, "v") as number[];
      const start = 2 + paddingBytes;
      const serializedData = start > data.length ? null : data.slice(start);

      expect(() => Marshal.load(serializedData)).toThrow(TypeError);
    });

    it("it calls set_cipher_key with the correct key", () => {
      const encryptor = newEncryptor(secret, { purpose: "testing", padSize: 24 });
      const message = encryptor.encrypt({ foo: "bar" });

      const messageKey = Base64.urlsafeDecode64(message).slice(1, 33);

      const callable = (cipher: Cipher, key: Uint8Array) => {
        expect([...key]).not.toEqual([...secret]);
        expect([...key]).not.toEqual([...messageKey]);

        cipher.key = key;
      };

      (encryptor as unknown as { setCipherKey: typeof callable }).setCipherKey = callable;
      encryptor.decrypt(message);
    });

    it("preserves symbols when payloads are not encoded into JSON", () => {
      const encryptor = newEncryptor(secret, { purpose: "testing", serializeJson: false });

      const encryptedMessage = encryptor.encrypt({ ":foo": "bar" });
      const decryptedMessage = encryptor.decrypt(encryptedMessage);

      expect(toHash(decryptedMessage)).toEqual({ ":foo": "bar" });
    });

    it("does not preserves symbols when payloads are encoded into JSON", () => {
      const encryptor = newEncryptor(secret, { purpose: "testing", serializeJson: true });

      const encryptedMessage = encryptor.encrypt({ foo: "bar" });
      const decryptedMessage = encryptor.decrypt(encryptedMessage);

      expect(toHash(decryptedMessage)).toEqual({ foo: "bar" });
    });
  });

  describe("V2", () => {
    const newEncryptor = (key: unknown, opts: EncryptorOptions = {}) => new Encryptor.V2(key, opts);

    allVersionsTests(Encryptor.V2, { serializeJson: false });
    allVersionsTests(Encryptor.V2, { serializeJson: true });

    it("encryptor with pad_size has message payload size to multiple of pad_size", () => {
      const encryptor = newEncryptor(secret, { purpose: "testing", padSize: 24 });
      const message = encryptor.encrypt({ foo: "bar".repeat(4) });

      const decodedMessage = Base64.strictDecode64(message);

      const encryptedPayload = decodedMessage.slice(1 + 32 + 12 + 16);

      expect(encryptedPayload.length % 24).toBe(0);
    });

    it("raises InvalidMessage on version mismatch", () => {
      const encryptor = newEncryptor(secret, { purpose: "testing" });
      const message = encryptor.encrypt({ foo: "bar" });

      const decodedMessage = Base64.strictDecode64(message);
      decodedMessage[0] = 1;
      const reencodedMessage = Base64.strictEncode64(decodedMessage);

      expect(() => encryptor.decrypt(reencodedMessage)).toThrow(Encryptor.InvalidMessage);
    });

    it("uses a secret cipher key for encryption and decryption", () => {
      const cipher = new OpenSSL.Cipher("aes-256-gcm");
      const encryptor = newEncryptor(secret);

      const message = encryptor.encrypt({ foo: "bar" });
      const rawMessage = Base64.strictDecode64(message);

      const salt = rawMessage.slice(1, 33);
      const iv = rawMessage.slice(33, 45);
      const authTag = rawMessage.slice(45, 61);

      cipher.decrypt();
      cipher.key = salt;
      cipher.iv = iv;
      cipher.authTag = authTag;
      cipher.authData = rawMessage.slice(0, 33);

      expect(() => {
        cipher.update(rawMessage.slice(61));
        cipher.final();
      }).toThrow(OpenSSL.Cipher.CipherError);
    });

    it("it calls set_cipher_key with the correct key", () => {
      const encryptor = newEncryptor(secret, { purpose: "testing", padSize: 24 });
      const message = encryptor.encrypt({ foo: "bar" });

      const messageKey = Base64.strictDecode64(message).slice(1, 33);

      const callable = (cipher: Cipher, key: Uint8Array) => {
        expect([...key]).not.toEqual([...secret]);
        expect([...key]).not.toEqual([...messageKey]);

        cipher.key = key;
      };

      (encryptor as unknown as { setCipherKey: typeof callable }).setCipherKey = callable;
      encryptor.decrypt(message);
    });

    it("preserves symbols when payloads are not encoded into JSON", () => {
      const encryptor = newEncryptor(secret, { purpose: "testing", serializeJson: false });

      const encryptedMessage = encryptor.encrypt({ ":foo": "bar" });
      const decryptedMessage = encryptor.decrypt(encryptedMessage);

      expect(toHash(decryptedMessage)).toEqual({ ":foo": "bar" });
    });

    it("does not preserves symbols when payloads are encoded into JSON", () => {
      const encryptor = newEncryptor(secret, { purpose: "testing", serializeJson: true });

      const encryptedMessage = encryptor.encrypt({ foo: "bar" });
      const decryptedMessage = encryptor.decrypt(encryptedMessage);

      expect(toHash(decryptedMessage)).toEqual({ foo: "bar" });
    });
  });

  describe("#encrypt", () => {
    it("encrypts the message with encrytor v1 when initialitialized with mode v1", () => {
      const encryptor = new Encryptor(secret, { mode: "v1" });

      const encryptedMessage = encryptor.encrypt({ foo: "bar" });
      const version = String.fromCharCode(Base64.urlsafeDecode64(encryptedMessage)[0]);

      expect(version).toBe("\x01");
    });

    it("encrypts the message with encrytor v1 when initialitialized with a mode other than v1", () => {
      const encryptor = new Encryptor(secret, { mode: "not-v1" });

      const encryptedMessage = encryptor.encrypt({ foo: "bar" });
      const version = String.fromCharCode(Base64.strictDecode64(encryptedMessage)[0]);

      expect(version).toBe("\x02");
    });
  });

  describe("#decrypt", () => {
    it("decrypts the message with encryptor v1 when initialized with mode v1", () => {
      const encryptor = new Encryptor(secret, { mode: "v1" });

      const encryptedMessage = encryptor.encrypt({ foo: "bar" });
      const decryptedMessage = encryptor.decrypt(encryptedMessage);

      expect(toHash(decryptedMessage)).toEqual({ foo: "bar" });
    });

    it("decrypts the message with encryptor v2 when initialized with mode v2", () => {
      const encryptor = new Encryptor(secret, { mode: "v2" });

      const encryptedMessage = encryptor.encrypt({ foo: "bar" });
      const decryptedMessage = encryptor.decrypt(encryptedMessage);

      expect(toHash(decryptedMessage)).toEqual({ foo: "bar" });
    });

    it("decrypts the message by trying to guess the encryptor when initialized without a mode", () => {
      const encryptorWithoutMode = new Encryptor(secret);
      const encryptorModeV1 = new Encryptor(secret, { mode: "v1" });
      const encryptorModeV2 = new Encryptor(secret, { mode: "v2" });

      const encryptedMessageV1 = encryptorModeV1.encrypt({ foo: "bar" });
      const encryptedMessageV2 = encryptorModeV2.encrypt({ foo: "bar" });

      const decryptedMessageV1 = encryptorWithoutMode.decrypt(encryptedMessageV1);
      const decryptedMessageV2 = encryptorWithoutMode.decrypt(encryptedMessageV2);

      expect(toHash(decryptedMessageV1)).toEqual({ foo: "bar" });
      expect(toHash(decryptedMessageV2)).toEqual({ foo: "bar" });
    });
  });
});
