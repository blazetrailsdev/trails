import { JWT } from "@blazetrails/jwt";
import type { Options } from "@blazetrails/omniauth/strategy.js";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { vi, type Mock, type MockInstance } from "vitest";
import { OpenIDConnect } from "../lib/omniauth-openid-connect.js";
import { JWK } from "../lib/json-jwt/jwk.js";
import type { AccessToken } from "../lib/openid-connect/access-token.js";
import type { Client } from "../lib/openid-connect/client.js";
import type { ConfigResponse } from "../lib/openid-connect/config.js";
import type { Expected, IdToken } from "../lib/openid-connect/id-token.js";
import { UserInfo } from "../lib/openid-connect/user-info.js";

type Params = Record<string, unknown>;
type OpenIDConnectPrivates = {
  issuer(): Promise<string>;
  storedState(): Promise<unknown>;
  discoverBang(): Promise<void>;
  decodeIdToken(idToken: unknown): Promise<IdToken>;
};

class DummyApp {
  call(_env: unknown): void {}
}

const rsaKeys: InstanceType<typeof OpenSSL.PKey.RSA>[] = [];
export const rsaKey = (index: number): InstanceType<typeof OpenSSL.PKey.RSA> =>
  (rsaKeys[index] ??= OpenSSL.PKey.RSA.generate(2048));

export const sign = (payload: Params, key: unknown, algorithm: string, header: Params = {}) =>
  JWT.encode(payload, key, algorithm, header);

export const signUnchecked = (payload: Params, key: string | Uint8Array, header: Params = {}) => {
  const input = [{ alg: "HS256", ...header }, payload]
    .map((part) => Buffer.from(globalThis.JSON.stringify(part)).toString("base64url"))
    .join(".");
  const { createHmac } = process.getBuiltinModule("node:crypto");
  return `${input}.${createHmac("sha256", key).update(input).digest("base64url")}`;
};

export const unsigned = (payload: Params) => JWT.encode(payload, null, "none");

export class StrategyTestCase {
  readonly identifier = "1234";
  readonly secret = "1234asdgat3";
  readonly issuer = "https://server.example.com";
  readonly nonce: string = SecureRandom.hex(16);
  readonly hmacSecret: string = SecureRandom.hex(16);
  readonly privateKey = rsaKey(0);
  readonly request: Params = {
    params: {},
    cookies: {},
    env: {},
    scheme: {},
    path: "",
    isSsl: () => false,
  };
  readonly userInfo = new UserInfo({
    sub: SecureRandom.hex(16),
    name: "Ada Lovelace",
    email: "ada@example.com",
    email_verified: true,
    nickname: "Ada",
    preferred_username: "ada.lovelace",
    given_name: "Ada",
    family_name: "Lovelace",
    gender: "female",
    picture: "https://example.com/ada.png",
    phone_number: "555-0100",
    website: "https://example.com/ada",
  });
  readonly strategy: OpenIDConnect;
  readonly privates: OpenIDConnectPrivates;
  readonly #userInfoStub: MockInstance;

  constructor() {
    this.strategy = new OpenIDConnect(new DummyApp());
    this.privates = this.strategy as unknown as OpenIDConnectPrivates;
    this.clientOptions.identifier = this.identifier;
    this.clientOptions.secret = this.secret;
    vi.spyOn(this.strategy, "request").mockReturnValue(this.request as never);
    this.#userInfoStub = vi.spyOn(this.strategy, "userInfo").mockResolvedValue(this.userInfo);
    vi.spyOn(this.strategy, "scriptName").mockReturnValue("");
  }

  get options(): Options {
    return this.strategy.options;
  }

  get clientOptions(): Options {
    return this.options.clientOptions as Options;
  }

  get client(): Client {
    return this.strategy.client();
  }

  get payload(): Params {
    const now = Math.floor(Date.now() / 1000);
    return {
      iss: this.issuer,
      aud: this.identifier,
      sub: "248289761001",
      nonce: this.nonce,
      exp: now + 1000,
      iat: now,
    };
  }

  get jwt(): string {
    return sign(this.payload, this.privateKey, "RS256");
  }

  get jwtWithHs256(): string {
    return sign(this.payload, this.hmacSecret, "HS256");
  }

  get jwtWithHs512(): string {
    return sign(this.payload, this.hmacSecret, "HS512");
  }

  get jwks(): { keys: JWK[] } {
    return { keys: [new JWK(this.privateKey)] };
  }

  unstubUserInfo(): void {
    this.#userInfoStub.mockRestore();
  }

  stubAccessToken(idToken: string = this.jwt): AccessToken & { userinfoBang: Mock } {
    const accessToken = {
      accessToken: null,
      refreshToken: null,
      expiresIn: null,
      scope: null,
      idToken,
      userinfoBang: vi.fn(async () => this.userInfo),
    };
    vi.spyOn(this.client, "accessTokenBang").mockResolvedValue(accessToken as never);
    return accessToken as never;
  }

  stubIdToken(expected: Expected, rawAttributes?: Params): IdToken & { verifyBang: Mock } {
    const verifyBang = vi.fn((actual: Expected) => {
      if (JSON.stringify(sorted(actual)) !== JSON.stringify(sorted(expected)))
        throw new Error(`unexpected verifyBang(${JSON.stringify(actual)})`);
      return true;
    });
    return {
      verifyBang,
      rawAttributes: rawAttributes ?? { sub: "sub", name: "name", email: "email" },
    } as never;
  }

  stubConfig(attributes: Partial<ConfigResponse> = {}): ConfigResponse {
    return {
      authorizationEndpoint: "https://example.com/authorization",
      tokenEndpoint: "https://example.com/token",
      userinfoEndpoint: "https://example.com/userinfo",
      jwksUri: "https://example.com/jwks",
      ...attributes,
    } as ConfigResponse;
  }
}

const sorted = (object: object) =>
  Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : 1)));
