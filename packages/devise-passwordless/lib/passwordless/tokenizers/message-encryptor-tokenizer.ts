import { TimeZone, Tryable, isBlank, type Duration } from "@blazetrails/activesupport";
import { KeyGenerator } from "@blazetrails/activesupport/key-generator";
import { InvalidMessage, MessageEncryptor } from "@blazetrails/activesupport/message-encryptor";
import { InvalidSignature } from "@blazetrails/activesupport/message-verifier";
import { Time } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { JSON } from "@blazetrails/ruby-compat/json";
import { cmp } from "@blazetrails/ruby-compat/comparable";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { Devise } from "../../namespaces.js";
import { ExpiredTokenError, InvalidTokenError } from "../../passwordless.js";

type Timestamp = { toF(): number };

interface Resource {
  toKey(): unknown;
  email: unknown;
}

interface ResourceClass<T> {
  findBy(conditions: { id: unknown }): Promise<T | null>;
  passwordlessExpireOldTokensOnSignIn: boolean;
}

interface TokenData {
  data: { resource: { key: unknown; email: unknown }; extra?: unknown };
  created_at: number;
  expires_at?: number;
}

export class MessageEncryptorTokenizer {
  static encode(
    resource: Resource,
    { extra = null, expiresAt = null }: { extra?: unknown; expiresAt?: Timestamp | null } = {},
  ): string {
    const now = Time.current();
    const len = MessageEncryptor.keyLen();
    const salt = SecureRandom.randomBytes(len);
    const key = new KeyGenerator(Devise.Passwordless.secretKey()!).generateKey(salt, len);
    const crypt = new MessageEncryptor(key, null, { serializer: JSON });
    const data: TokenData = {
      data: {
        resource: {
          key: resource.toKey(),
          email: resource.email,
        },
      },
      created_at: now.toF(),
    };
    if (extra != null && extra !== false) data.data.extra = extra;
    if (expiresAt != null) data.expires_at = expiresAt.toF();
    const encryptedData = crypt.encryptAndSign(data);
    const saltBase64 = Base64.strictEncode64(salt);
    return `${saltBase64}:${encryptedData}`;
  }

  static async decode<T>(
    token: string | null,
    resourceClass: ResourceClass<T>,
    {
      asOf = Time.current(),
      expireDuration = Devise.passwordlessLoginWithin,
    }: { asOf?: Timestamp; expireDuration?: Duration } = {},
  ): Promise<[T | null, TokenData]> {
    if (isBlank(token)) throw new InvalidTokenError();
    const [saltBase64, encryptedData] = stringSplit(token!, ":");
    if (isBlank(saltBase64) || isBlank(encryptedData)) throw new InvalidTokenError();
    let salt;
    try {
      salt = Base64.strictDecode64(saltBase64);
    } catch (e) {
      if (!(e instanceof ArgumentError)) throw e;
      throw new InvalidTokenError();
    }
    const len = MessageEncryptor.keyLen();
    const key = new KeyGenerator(Devise.Passwordless.secretKey()!).generateKey(salt, len);
    const crypt = new MessageEncryptor(key, null, { serializer: JSON });
    let decryptedData;
    try {
      decryptedData = crypt.decryptAndVerify(encryptedData) as TokenData;
    } catch (e) {
      if (!(e instanceof InvalidSignature || e instanceof InvalidMessage)) throw e;
      throw new InvalidTokenError();
    }

    let expirationTime = decryptedData.expires_at;
    if (expirationTime == null) {
      const createdAt = TimeZone.find("UTC")!.at(decryptedData.created_at);
      expirationTime = createdAt.plus(expireDuration).toF();
    }

    if (asOf.toF() > expirationTime) {
      throw new ExpiredTokenError();
    }

    const resource = await resourceClass.findBy({ id: decryptedData.data.resource.key });

    if (resourceClass.passwordlessExpireOldTokensOnSignIn) {
      const lastLogin = Tryable.try(resource, "current_sign_in_at") as Time | null;
      if (lastLogin != null) {
        const tokenCreatedAt = TimeZone.find("UTC")!.at(decryptedData.created_at);
        if (cmp(tokenCreatedAt, lastLogin)! < 0) {
          throw new ExpiredTokenError();
        }
      }
    }

    return [resource, decryptedData];
  }
}

Devise.Passwordless.MessageEncryptorTokenizer = MessageEncryptorTokenizer;
