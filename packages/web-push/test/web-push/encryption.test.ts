import { ArgumentError } from "@blazetrails/ruby-compat";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { describe, expect, it } from "vitest";
import { Encryption } from "../../lib/encryption.js";
import { WebPush } from "../../lib/web-push.js";

describe("WebPush::Encryption", () => {
  describe("#encrypt", () => {
    const curve = OpenSSL.PKey.EC.generate("prime256v1");
    const p256dh = Base64.urlsafeEncode64(curve.publicKey!.toBn().toS(2));
    const auth = Base64.urlsafeEncode64(SecureRandom.randomBytes(16));

    function decrypt(payload: Uint8Array): string {
      const salt = payload.slice(0, 16);
      const rs = new DataView(payload.buffer, payload.byteOffset + 16, 4).getUint32(0);
      const idlen = payload[20];
      const serverkey16bn = payload.slice(21, 21 + idlen);
      const ciphertext = payload.slice(21 + idlen, 21 + idlen + rs);

      expect(payload.length).toBe(21 + idlen + rs);

      const group = new OpenSSL.PKey.EC.Group("prime256v1");
      const serverPublicKeyBn = new OpenSSL.BN(
        Array.from(serverkey16bn, (b) => b.toString(16).padStart(2, "0")).join(""),
        16,
      );
      const serverPublicKey = new OpenSSL.PKey.EC.Point(group, serverPublicKeyBn);
      const sharedSecret = curve.dhComputeKey(serverPublicKey);

      const clientPublicKeyBn = curve.publicKey!.toBn();
      const clientAuthToken = WebPush.decode64(auth);

      const info = Uint8Array.from([
        ...new TextEncoder().encode("WebPush: info\0"),
        ...clientPublicKeyBn.toS(2),
        ...serverPublicKeyBn.toS(2),
      ]);
      const prk = OpenSSL.KDF.hkdf(sharedSecret, {
        salt: clientAuthToken,
        info,
        hash: "SHA256",
        length: 32,
      });
      const contentEncryptionKey = OpenSSL.KDF.hkdf(prk, {
        salt,
        info: "Content-Encoding: aes128gcm\0",
        hash: "SHA256",
        length: 16,
      });
      const nonce = OpenSSL.KDF.hkdf(prk, {
        salt,
        info: "Content-Encoding: nonce\0",
        hash: "SHA256",
        length: 12,
      });

      return decryptCiphertext(ciphertext, contentEncryptionKey, nonce);
    }

    function decryptCiphertext(ciphertext: Uint8Array, key: Uint8Array, nonce: Uint8Array): string {
      const secretData = ciphertext.slice(0, ciphertext.length - 16);
      const authTag = ciphertext.slice(ciphertext.length - 16);
      const decipher = new OpenSSL.Cipher("aes-128-gcm");
      decipher.decrypt();
      decipher.key = key;
      decipher.iv = nonce;
      decipher.authTag = authTag;

      const decrypted = Uint8Array.from([...decipher.update(secretData), ...decipher.final()]);

      expect(Array.from(decrypted.slice(-2))).toEqual([2, 0]);

      return new TextDecoder().decode(decrypted.slice(0, decrypted.length - 2));
    }

    it("returns ECDH encrypted cipher text, salt, and server_public_key", () => {
      const payload = Encryption.encrypt("Hello World", p256dh, auth);
      expect(decrypt(payload)).toBe("Hello World");
    });

    it("returns error when message is blank", () => {
      expect(() => Encryption.encrypt(null, p256dh, auth)).toThrow(ArgumentError);
      expect(() => Encryption.encrypt("", p256dh, auth)).toThrow(ArgumentError);
    });

    it("returns error when p256dh is blank", () => {
      expect(() => Encryption.encrypt("Hello world", null, auth)).toThrow(ArgumentError);
      expect(() => Encryption.encrypt("Hello world", "", auth)).toThrow(ArgumentError);
    });

    it("returns error when auth is blank", () => {
      expect(() => Encryption.encrypt("Hello world", p256dh, "")).toThrow(ArgumentError);
      expect(() => Encryption.encrypt("Hello world", p256dh, null)).toThrow(ArgumentError);
    });

    it("handles unpadded base64 encoded subscription keys", () => {
      const unpaddedP256dh = p256dh.replace(/=*$/, "");
      const unpaddedAuth = auth.replace(/=*$/, "");

      const payload = Encryption.encrypt("Hello World", unpaddedP256dh, unpaddedAuth);
      expect(decrypt(payload)).toBe("Hello World");
    });
  });
});
