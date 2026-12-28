import {
  genericTokenEndpointRequest,
  type AuthorizationServer,
  type ClientAuth,
} from "oauth4webapi";
import { JWT, KeyBase } from "@blazetrails/jwt";
import { isPresent } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { isPlainHash, rbObjAsString, rtest } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { URI } from "@blazetrails/ruby-compat/uri";
import { attrMissingBang } from "../attr-required.js";
import { request } from "../openid-connect/http-client.js";
import { compactHash, redirectUri } from "./util.js";

type Params = Record<string, unknown>;

const JWT_BEARER = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";

const EC_ALGORITHMS: Record<string, string> = {
  prime256v1: "ES256",
  secp384r1: "ES384",
  secp521r1: "ES512",
  secp256k1: "ES256K",
};

/** @noRailsEquivalent PERMANENT */
export class ClientError extends StandardError {
  readonly status: number;
  readonly response: Params;

  /** @noRailsEquivalent PERMANENT */
  constructor(status: number, response: Params) {
    super([response.error, response.error_description].filter((x) => x != null).join(" :: "));
    this.status = status;
    this.response = response;
  }
}

/** @noRailsEquivalent PERMANENT */
export abstract class Client<Token> {
  static readonly Error: typeof ClientError = ClientError;

  readonly identifier: unknown;
  readonly secret: unknown;
  readonly privateKey: unknown;
  readonly scheme: unknown;
  readonly host: unknown;
  readonly port: unknown;
  readonly authorizationEndpoint: unknown;
  readonly tokenEndpoint: unknown;
  redirectUri: unknown;
  #grant: Params = { grant_type: "client_credentials" };

  /** @noRailsEquivalent PERMANENT */
  constructor(attributes: object) {
    if (this.attribute(attributes, "certificate") != null) {
      throw new ArgumentError(
        "clientOptions.certificate is not supported: fetch cannot send a client certificate",
      );
    }
    this.identifier = this.attribute(attributes, "identifier");
    this.secret = this.attribute(attributes, "secret");
    this.privateKey = this.attribute(attributes, "privateKey");
    this.redirectUri = this.attribute(attributes, "redirectUri");
    this.scheme = this.attribute(attributes, "scheme");
    this.host = this.attribute(attributes, "host");
    this.port = this.attribute(attributes, "port");
    this.authorizationEndpoint =
      this.attribute(attributes, "authorizationEndpoint") ?? "/oauth2/authorize";
    this.tokenEndpoint = this.attribute(attributes, "tokenEndpoint") ?? "/oauth2/token";
    attrMissingBang({ identifier: this.identifier });
  }

  /** @noRailsEquivalent PERMANENT */
  authorizationUri(params: Params = {}): string {
    return redirectUri(this.absoluteUriFor(this.authorizationEndpoint), {
      ...params,
      redirect_uri: params.redirect_uri ?? this.redirectUri,
      response_type: rbFArray(params.response_type ?? "code").join(" "),
      scope: rbFArray(params.scope).join(" "),
      client_id: this.identifier,
    });
  }

  set authorizationCode(code: unknown) {
    attrMissingBang({ code });
    this.#grant = { grant_type: "authorization_code", code, redirect_uri: this.redirectUri };
  }

  /** @noRailsEquivalent PERMANENT */
  async accessTokenBang({ clientAuthMethod, scope, ...options }: Params = {}): Promise<Token> {
    const clientAuth = this.clientAuth(rbObjAsString(clientAuthMethod ?? "basic"));
    const { grant_type, ...params } = compactHash({
      scope: isPresent(scope) ? rbFArray(scope).join(" ") : null,
      ...this.#grant,
      ...options,
    });
    const { status, body } = await request((requestOptions) =>
      genericTokenEndpointRequest(
        this.authorizationServer(),
        { client_id: rbObjAsString(this.identifier) },
        clientAuth,
        grant_type as string,
        Object.entries(params).map(([key, value]) => [key, rbObjAsString(value)]),
        requestOptions,
      ),
    );
    if (status === 200 || status === 201) return await this.handleSuccessResponse(body);
    throw new ClientError(status, isPlainHash(body) ? body : { error: "Unknown" });
  }

  protected abstract handleSuccessResponse(body: unknown): Promise<Token>;

  protected authorizationServer(): AuthorizationServer {
    const tokenEndpoint = this.absoluteUriFor(this.tokenEndpoint);
    return { issuer: tokenEndpoint, token_endpoint: tokenEndpoint };
  }

  protected attribute(attributes: object, key: string): unknown {
    return hashAref(attributes, key);
  }

  protected absoluteUriFor(endpoint: unknown): string {
    if (typeof endpoint !== "string") throw new RuntimeError("Invalid format of URI is given.");
    const uri = URI.parse(endpoint);
    uri.scheme ??= rtest(this.scheme) ? rbObjAsString(this.scheme) : "https";
    uri.host ??= rtest(this.host) ? rbObjAsString(this.host) : null;
    uri.port ??= rtest(this.port) ? (this.port as number | string) : null;
    if (uri.host == null) throw new RuntimeError("No Host Info");
    return URI.parse(uri.toString()).toString();
  }

  private clientAuth(clientAuthMethod: string): ClientAuth {
    switch (clientAuthMethod) {
      case "basic":
        return this.basicAuth(
          URI.encodeWwwFormComponent(rbObjAsString(this.identifier)),
          URI.encodeWwwFormComponent(rbObjAsString(this.secret)),
        );
      case "basic_without_www_form_urlencode":
        return this.basicAuth(rbObjAsString(this.identifier), rbObjAsString(this.secret));
      case "jwt_bearer":
        return (as, _client, body) => {
          body.set("client_assertion_type", JWT_BEARER);
          body.set("client_assertion", this.clientAssertion(as.token_endpoint!));
        };
      case "mtls":
      case "mtls_basic":
        throw new ArgumentError(
          `clientAuthMethod "${clientAuthMethod}" is not supported: fetch cannot send a client certificate`,
        );
      case "saml2_bearer":
        throw new ArgumentError(
          'clientAuthMethod "saml2_bearer" is not supported: there is no option for the assertion',
        );
      default:
        return (_as, client, body) => {
          body.set("client_id", client.client_id);
          if (isPresent(this.secret)) body.set("client_secret", rbObjAsString(this.secret));
        };
    }
  }

  private basicAuth(identifier: string, secret: string): ClientAuth {
    return (_as, _client, _body, headers) => {
      headers.set("authorization", `Basic ${Base64.strictEncode64(`${identifier}:${secret}`)}`);
    };
  }

  private clientAssertion(aud: string): string {
    const jwk = this.privateKey instanceof KeyBase ? this.privateKey : null;
    const key = jwk != null ? jwk.signingKey() : (this.privateKey ?? this.secret);
    let algorithm = "HS256";
    if (key instanceof OpenSSL.PKey.RSA) algorithm = "RS256";
    else if (key instanceof OpenSSL.PKey.EC) algorithm = EC_ALGORITHMS[key.group.curveName];
    else if (this.privateKey != null) {
      throw new ArgumentError(
        "clientOptions.privateKey must be an OpenSSL::PKey::RSA, an OpenSSL::PKey::EC or a JWT::JWK",
      );
    }
    const iat = Math.trunc(Date.now() / 1000);
    return JWT.encode(
      {
        iss: this.identifier,
        sub: this.identifier,
        aud,
        jti: SecureRandom.hex(16),
        iat,
        exp: iat + 180,
      },
      key,
      algorithm,
      { typ: "JWT", ...(jwk != null && { kid: jwk.kid() }) },
    );
  }
}
