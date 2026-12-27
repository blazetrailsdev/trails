import { JWT } from "@blazetrails/jwt";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { JSON } from "@blazetrails/ruby-compat/json";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { rbObjAsString, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import type { HTTP as URIHTTP } from "@blazetrails/ruby-compat/uri";
import { kernelURI } from "@blazetrails/ruby-compat/uri/common";
import { TokenValidationError } from "./errors.js";

type Params = Record<string, unknown>;
type Key = string | ReturnType<typeof OpenSSL.PKey.read> | null;

/** @noRailsEquivalent PERMANENT */
export interface JWTValidatorOptions {
  domain: string;
  issuer?: string;
  clientId: string;
  clientSecret?: string | null;
}

export class JWTValidator {
  issuer: string;
  domain: string;
  private _clientId: string;
  private _clientSecret: string | null;
  private _jwks?: Params;

  constructor(options: JWTValidatorOptions, _authorizeParams: object = {}) {
    this.domain = this.uriString(options.domain);

    this.issuer = this.domain;
    if (rbObjRespondTo(options, "issuer")) this.issuer = this.uriString(options.issuer!);

    this._clientId = options.clientId;
    this._clientSecret = options.clientSecret ?? null;
  }

  async verifySignature(jwt: string): Promise<[Key, string]> {
    const head = this.tokenHead(jwt);
    const [key, alg] = await this.extractKey(head);

    JWT.decode(jwt, key, true, this.decodeOpts(alg));
    return [key, alg];
  }

  async decode(jwt: string): Promise<[Params, Params]> {
    const head = this.tokenHead(jwt);
    const [key, alg] = await this.extractKey(head);

    return JWT.decode(jwt, key, true, this.decodeOpts(alg)) as [Params, Params];
  }

  tokenHead(jwt: string): Params {
    const jwtParts = stringSplit(jwt, ".");
    if (this.isBlank(jwtParts) || this.isBlank(jwtParts[0])) return {};

    return this.jsonParse(Base64.decode64(jwtParts[0]));
  }

  jwksPublicCert(x5c: string | Uint8Array): Key {
    x5c = Base64.decode64(x5c as string);

    return new OpenSSL.X509.Certificate(x5c).publicKey;
  }

  async jwksKey(key: string, kid: unknown): Promise<unknown> {
    if (this.isBlank((await this.jwks()).keys)) return null;

    const matchingJwk = ((await this.jwks()).keys as Params[]).find((jwk) =>
      rbEqual(jwk.kid ?? null, kid ?? null),
    );
    return matchingJwk ? (hashAref(matchingJwk, key) ?? null) : null;
  }

  /** @internal */
  private decodeOpts(alg: string): Params {
    return {
      algorithm: alg,
      verifyExpiration: false,
      verifyIat: false,
      verifyIss: false,
      verifyAud: false,
      verifyJti: false,
      verifySubj: false,
      verifyNotBefore: false,
    };
  }

  /** @internal */
  private async extractKey(head: Params): Promise<[Key, string]> {
    if (head.alg === "RS256") {
      return [await this.rs256DecodeKey(head.kid), head.alg];
    } else if (head.alg === "HS256") {
      return [this._clientSecret, head.alg];
    } else {
      throw new TokenValidationError(
        `Signature algorithm of ${rbObjAsString(head.alg ?? null)} is not supported. Expected the ID token to be signed with RS256 or HS256`,
      );
    }
  }

  /** @internal */
  private async rs256DecodeKey(kid: unknown): Promise<Key> {
    const jwksX5c = (await this.jwksKey("x5c", kid)) as string[] | null;

    if (jwksX5c == null) {
      throw new TokenValidationError(
        `Could not find a public key for Key ID (kid) '${rbObjAsString(kid ?? null)}'`,
      );
    }

    return this.jwksPublicCert(jwksX5c[0]);
  }

  /** @internal */
  private async jwks(): Promise<Params> {
    const jwksUri = kernelURI(this.domain + ".well-known/jwks.json");
    return (this._jwks ??= this.jsonParse((await HTTP.get(jwksUri as URIHTTP)) as Uint8Array));
  }

  /** @internal */
  private isBlank(obj: unknown): boolean {
    return rbObjRespondTo(obj, "isEmpty") ? isEmpty(obj as object) : !rtest(obj);
  }

  /**
   * @internal
   * @missingRailsArgs parse — PERMANENT
   */
  private jsonParse(json: string | Uint8Array): Params {
    return JSON.parse(json) as Params;
  }

  /** @internal */
  private uriString(uri: string): string {
    let tempDomain: string | ReturnType<typeof kernelURI> = kernelURI(uri);
    if (tempDomain.scheme == null) tempDomain = kernelURI(`https://${uri}`);
    tempDomain = tempDomain.toString();
    return tempDomain.endsWith("/") ? tempDomain : `${tempDomain}/`;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => JWTValidator, null, "OmniAuth::Auth0::JWTValidator"]]);
