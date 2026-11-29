import { WebPush as WebPushSeat } from "./namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { WebPush } from "./web-push.js";

function bytes(value: string | Uint8Array): Uint8Array {
  return typeof value === "string" ? new TextEncoder().encode(value) : value;
}

function concat(...parts: (string | Uint8Array)[]): Uint8Array {
  const bs = parts.map(bytes);
  const out = new Uint8Array(bs.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of bs) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export const Encryption = {
  encrypt(
    message: string | Uint8Array | null | undefined,
    p256dh: string | null | undefined,
    auth: string | null | undefined,
  ): Uint8Array {
    Encryption.assertArguments(message, p256dh, auth);

    const groupName = "prime256v1";
    const hash = "SHA256";
    const salt = SecureRandom.bytes(16);

    const server = OpenSSL.PKey.EC.generate(groupName);
    const serverPublicKeyBn = server.publicKey!.toBn();

    const group = new OpenSSL.PKey.EC.Group(groupName);
    const clientPublicKeyBn = new OpenSSL.BN(WebPush.decode64(p256dh!), 2);
    const clientPublicKey = new OpenSSL.PKey.EC.Point(group, clientPublicKeyBn);

    const sharedSecret = server.dhComputeKey(clientPublicKey);

    const clientAuthToken = WebPush.decode64(auth!);

    const info = concat("WebPush: info\0", clientPublicKeyBn.toS(2), serverPublicKeyBn.toS(2));
    const contentEncryptionKeyInfo = "Content-Encoding: aes128gcm\0";
    const nonceInfo = "Content-Encoding: nonce\0";

    const prk = OpenSSL.KDF.hkdf(sharedSecret, { salt: clientAuthToken, info, hash, length: 32 });

    const contentEncryptionKey = OpenSSL.KDF.hkdf(prk, {
      salt,
      info: contentEncryptionKeyInfo,
      hash,
      length: 16,
    });

    const nonce = OpenSSL.KDF.hkdf(prk, { salt, info: nonceInfo, hash, length: 12 });

    const ciphertext = Encryption.encryptPayload(bytes(message!), contentEncryptionKey, nonce);

    const serverkey16bn = Encryption.convert16bit(serverPublicKeyBn);
    const rs = ciphertext.length;
    if (rs > 4096) throw new ArgumentError("encrypted payload is too big");

    const aes128gcmheader = concat(
      salt,
      Uint8Array.of((rs >>> 24) & 0xff, (rs >>> 16) & 0xff, (rs >>> 8) & 0xff, rs & 0xff),
      Uint8Array.of(serverkey16bn.length),
      serverkey16bn,
    );

    return concat(aes128gcmheader, ciphertext);
  },

  /** @internal */
  encryptPayload(
    plaintext: Uint8Array,
    contentEncryptionKey: Uint8Array,
    nonce: Uint8Array,
  ): Uint8Array {
    const cipher = new OpenSSL.Cipher("aes-128-gcm");
    cipher.encrypt();
    cipher.key = contentEncryptionKey;
    cipher.iv = nonce;
    const text = cipher.update(plaintext);
    const padding = cipher.update(Uint8Array.of(2, 0));
    const eText = concat(text, padding, cipher.final());
    const eTag = cipher.authTag;

    return concat(eText, eTag);
  },

  /** @internal */
  convert16bit(key: InstanceType<typeof OpenSSL.BN>): Uint8Array {
    const hex = key.toS(16);
    return Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
  },

  /** @internal */
  assertArguments(message: unknown, p256dh: unknown, auth: unknown): void {
    if (Encryption.isBlank(message)) throw new ArgumentError("message cannot be blank");
    if (Encryption.isBlank(p256dh)) throw new ArgumentError("p256dh cannot be blank");
    if (Encryption.isBlank(auth)) throw new ArgumentError("auth cannot be blank");
  },

  /** @internal */
  isBlank(value: unknown): boolean {
    return value == null || (value as { length: number }).length === 0;
  },
};

WebPushSeat.Encryption = Encryption;
