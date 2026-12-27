import { Time } from "@blazetrails/date";
import { JWT } from "@blazetrails/jwt";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { JSON } from "@blazetrails/ruby-compat/json";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { numericMinus, numericPlus, rbIntegerTypeP } from "@blazetrails/ruby-compat/numeric";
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

  async verify(jwt: string | null | undefined, authorizeParams: object = {}): Promise<Params> {
    if (!rtest(jwt)) {
      throw new TokenValidationError("ID token is required but missing");
    }

    const parts = stringSplit(jwt, ".");
    if (parts.length !== 3) {
      throw new TokenValidationError("ID token could not be decoded");
    }

    const [idToken] = await this.decode(jwt);
    this.verifyClaims(idToken, authorizeParams);

    return idToken;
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

  /** @internal */
  private verifyClaims(idToken: Params, authorizeParams: object): void {
    const params = authorizeParams as Params;
    const leeway = hashAref(params, "leeway") ?? 60;
    const maxAge = hashAref(params, "max_age");
    const nonce = hashAref(params, "nonce");
    const organization = hashAref(params, "organization");

    this.verifyIss(idToken);
    this.verifySub(idToken);
    this.verifyAud(idToken);
    this.verifyExpiration(idToken, leeway);
    this.verifyIat(idToken);
    this.verifyNonce(idToken, nonce);
    this.verifyAzp(idToken);
    this.verifyAuthTime(idToken, leeway, maxAge);
    this.verifyOrg(idToken, organization as string | null);
  }

  /** @internal */
  private verifyIss(idToken: Params): void {
    const issuer = idToken["iss"];
    if (!rtest(issuer)) {
      throw new TokenValidationError("Issuer (iss) claim must be a string present in the ID token");
    } else if (this.issuer !== issuer) {
      throw new TokenValidationError(
        `Issuer (iss) claim mismatch in the ID token, expected (${this.issuer}), found (${rbObjAsString(idToken["iss"])})`,
      );
    }
  }

  /** @internal */
  private verifySub(idToken: Params): void {
    const subject = idToken["sub"];
    if (!rtest(subject) || typeof subject !== "string" || subject.length === 0) {
      throw new TokenValidationError(
        "Subject (sub) claim must be a string present in the ID token",
      );
    }
  }

  /** @internal */
  private verifyAud(idToken: Params): void {
    const audience = idToken["aud"];
    if (!rtest(audience) || !(typeof audience === "string" || Array.isArray(audience))) {
      throw new TokenValidationError(
        "Audience (aud) claim must be a string or array of strings present in the ID token",
      );
    } else if (Array.isArray(audience) && !audience.includes(this._clientId)) {
      throw new TokenValidationError(
        `Audience (aud) claim mismatch in the ID token; expected ${this._clientId} but was not one of ${audience.join(", ")}`,
      );
    } else if (typeof audience === "string" && audience !== this._clientId) {
      throw new TokenValidationError(
        `Audience (aud) claim mismatch in the ID token; expected ${this._clientId} but found ${audience}`,
      );
    }
  }

  /** @internal */
  private verifyExpiration(idToken: Params, leeway: unknown): void {
    const expiration = idToken["exp"];
    if (!rtest(expiration) || !rbIntegerTypeP(expiration)) {
      throw new TokenValidationError(
        "Expiration time (exp) claim must be a number present in the ID token",
      );
    } else if (expiration <= (numericMinus(Time.now().toI(), leeway) as number)) {
      throw new TokenValidationError(
        `Expiration time (exp) claim error in the ID token; current time (${Time.now().toString()}) is after expiration time (${Time.at(numericPlus(expiration, leeway)).toString()})`,
      );
    }
  }

  /** @internal */
  private verifyIat(idToken: Params): void {
    if (!rtest(idToken["iat"])) {
      throw new TokenValidationError(
        "Issued At (iat) claim must be a number present in the ID token",
      );
    }
  }

  /** @internal */
  private verifyNonce(idToken: Params, nonce: unknown): void {
    if (rtest(nonce)) {
      const receivedNonce = idToken["nonce"];
      if (!rtest(receivedNonce)) {
        throw new TokenValidationError(
          "Nonce (nonce) claim must be a string present in the ID token",
        );
      } else if (nonce !== receivedNonce) {
        throw new TokenValidationError(
          `Nonce (nonce) claim value mismatch in the ID token; expected (${rbObjAsString(nonce)}), found (${rbObjAsString(receivedNonce)})`,
        );
      }
    }
  }

  /** @internal */
  private verifyAzp(idToken: Params): void {
    const audience = idToken["aud"];
    if (Array.isArray(audience) && audience.length > 1) {
      const azp = idToken["azp"];
      if (!rtest(azp) || typeof azp !== "string") {
        throw new TokenValidationError(
          "Authorized Party (azp) claim must be a string present in the ID token when Audience (aud) claim has multiple values",
        );
      } else if (azp !== this._clientId) {
        throw new TokenValidationError(
          `Authorized Party (azp) claim mismatch in the ID token; expected (${this._clientId}), found (${azp})`,
        );
      }
    }
  }

  /** @internal */
  private verifyAuthTime(idToken: Params, leeway: unknown, maxAge: unknown): void {
    if (rtest(maxAge)) {
      const authTime = idToken["auth_time"];
      if (!rtest(authTime) || !rbIntegerTypeP(authTime)) {
        throw new TokenValidationError(
          "Authentication Time (auth_time) claim must be a number present in the ID token when Max Age (max_age) is specified",
        );
      } else if (
        Time.now().toI() > (numericPlus(numericPlus(authTime, maxAge), leeway) as number)
      ) {
        throw new TokenValidationError(
          `Authentication Time (auth_time) claim in the ID token indicates that too much time has passed since the last end-user authentication. Current time (${Time.now().toString()}) is after last auth time (${Time.at(numericPlus(numericPlus(authTime, maxAge), leeway)).toString()})`,
        );
      }
    }
  }

  /** @internal */
  private verifyOrg(idToken: Params, organization: string | null): void {
    if (!rtest(organization)) return;

    const validateAsId = organization.startsWith("org_");

    if (validateAsId) {
      const orgId = idToken["org_id"];
      if (!rtest(orgId) || typeof orgId !== "string") {
        throw new TokenValidationError(
          "Organization Id (org_id) claim must be a string present in the ID token",
        );
      } else if (orgId !== organization) {
        throw new TokenValidationError(
          `Organization Id (org_id) claim value mismatch in the ID token; expected '${organization}', found '${orgId}'`,
        );
      }
    } else {
      const orgName = idToken["org_name"];
      if (!rtest(orgName) || typeof orgName !== "string") {
        throw new TokenValidationError(
          "Organization Name (org_name) claim must be a string present in the ID token",
        );
      } else if (orgName !== organization.toLowerCase()) {
        throw new TokenValidationError(
          `Organization Name (org_name) claim value mismatch in the ID token; expected '${organization}', found '${orgName}'`,
        );
      }
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => JWTValidator, null, "OmniAuth::Auth0::JWTValidator"]]);
