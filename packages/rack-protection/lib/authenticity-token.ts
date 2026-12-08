import { Request, type RackEnv } from "@blazetrails/rack";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { chomp } from "@blazetrails/ruby-compat/string/chomp";

import { Base } from "./base.js";

type Session = Record<string, unknown>;

export class AuthenticityToken extends Base {
  static readonly TOKEN_LENGTH = 32;

  static {
    this.defaultOptions({ authenticityParam: "authenticity_token", key: "csrf", allowIf: null });
  }

  static token(
    session: Session,
    { path = null, method = "post" }: { path?: string | null; method?: string | null } = {},
  ): string {
    return new this(null).maskAuthenticityToken(session, { path, method });
  }

  static randomToken(): string {
    return SecureRandom.urlsafeBase64(AuthenticityToken.TOKEN_LENGTH, {
      padding: false,
    } as unknown as boolean);
  }

  override isAccepts(env: RackEnv): unknown {
    try {
      const session = this.session(env);
      this.setToken(session);

      return (
        this.isSafe(env) ||
        this.isValidToken(env, env["HTTP_X_CSRF_TOKEN"] as string | undefined) ||
        this.isValidToken(env, new Request(env).params[this.options.authenticityParam]) ||
        (this.options.allowIf == null ? null : rbProcCall(this.options.allowIf, env))
      );
    } catch (e) {
      if (e instanceof Exception && !(e instanceof StandardError)) throw e;
      return false;
    }
  }

  maskAuthenticityToken(
    session: Session,
    { path = null, method = "post" }: { path?: string | null; method?: string | null } = {},
  ): string {
    this.setToken(session);

    const token =
      path != null && method != null
        ? this.perFormToken(session, path, method)
        : this.globalToken(session);

    return this.maskToken(token);
  }

  static readonly GLOBAL_TOKEN_IDENTIFIER = "!real_csrf_token";

  /** @internal */
  protected setToken(session: Session): unknown {
    const key = this.options.key;
    const token = hashAref(session, key);
    if (token != null && token !== false) return token;
    return hashAset(session, key, (this.constructor as typeof AuthenticityToken).randomToken());
  }

  /** @internal */
  protected isValidToken(env: RackEnv, token: string | Uint8Array | null | undefined): boolean {
    if (token == null || typeof token !== "string" || token.length === 0) return false;

    const session = this.session(env);

    try {
      token = this.decodeToken(token);
    } catch (e) {
      if (e instanceof ArgumentError) return false;
      throw e;
    }

    if (this.isUnmaskedToken(token)) {
      return this.compareWithRealToken(token, session);
    } else if (this.isMaskedToken(token)) {
      token = this.unmaskToken(token);

      return (
        this.compareWithGlobalToken(token, session) ||
        this.compareWithRealToken(token, session) ||
        this.compareWithPerFormToken(token, session, new Request(env))
      );
    } else {
      return false;
    }
  }

  /** @internal */
  protected maskToken(token: Uint8Array): string {
    const oneTimePad = SecureRandom.randomBytes(token.length);
    const encryptedToken = this.xorByteStrings(oneTimePad, token);
    const maskedToken = Uint8Array.of(...oneTimePad, ...encryptedToken);
    return this.encodeToken(maskedToken);
  }

  /** @internal */
  protected unmaskToken(maskedToken: Uint8Array): Uint8Array {
    const tokenLength = Math.floor(maskedToken.length / 2);
    const oneTimePad = maskedToken.subarray(0, tokenLength);
    const encryptedToken = maskedToken.subarray(tokenLength);
    return this.xorByteStrings(oneTimePad, encryptedToken);
  }

  /** @internal */
  protected isUnmaskedToken(token: Uint8Array): boolean {
    return token.length === AuthenticityToken.TOKEN_LENGTH;
  }

  /** @internal */
  protected isMaskedToken(token: Uint8Array): boolean {
    return token.length === AuthenticityToken.TOKEN_LENGTH * 2;
  }

  /** @internal */
  protected compareWithRealToken(token: Uint8Array, session: Session): boolean {
    return this.secureCompare(token, this.realToken(session));
  }

  /** @internal */
  protected compareWithGlobalToken(token: Uint8Array, session: Session): boolean {
    return this.secureCompare(token, this.globalToken(session));
  }

  /** @internal */
  protected compareWithPerFormToken(
    token: Uint8Array,
    session: Session,
    request: Request,
  ): boolean {
    return this.secureCompare(
      token,
      this.perFormToken(session, chomp(request.path, "/"), request.requestMethod),
    );
  }

  /** @internal */
  protected realToken(session: Session): Uint8Array {
    return this.decodeToken(hashAref(session, this.options.key) as string);
  }

  /** @internal */
  protected globalToken(session: Session): Uint8Array {
    return this.tokenHmac(session, AuthenticityToken.GLOBAL_TOKEN_IDENTIFIER);
  }

  /** @internal */
  protected perFormToken(session: Session, path: string, method: string): Uint8Array {
    return this.tokenHmac(session, `${path}#${method.toLowerCase()}`);
  }

  /** @internal */
  protected encodeToken(token: Uint8Array): string {
    return Base64.urlsafeEncode64(token);
  }

  /** @internal */
  protected decodeToken(token: string): Uint8Array {
    return Base64.urlsafeDecode64(token);
  }

  /** @internal */
  protected tokenHmac(session: Session, identifier: string): Uint8Array {
    return OpenSSL.HMAC.digest(OpenSSL.Digest.new("SHA256"), this.realToken(session), identifier);
  }

  /** @internal */
  protected xorByteStrings(s1: Uint8Array, s2: Uint8Array): Uint8Array {
    s2 = s2.slice();
    const size = s1.length;
    let i = 0;
    while (i < size) {
      s2[i] = s1[i] ^ s2[i];
      i += 1;
    }
    return s2;
  }
}
