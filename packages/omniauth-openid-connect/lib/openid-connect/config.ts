import { discoveryRequest, processDiscoveryResponse, type AuthorizationServer } from "oauth4webapi";
import { isBlank } from "@blazetrails/activesupport";
import { isPlainHash } from "@blazetrails/ruby-compat/object";
import { Set } from "../json-jwt/jwk.js";
import { DiscoveryFailed } from "./exception.js";
import { httpClient, request } from "./http-client.js";

const REQUIRED = [
  "issuer",
  "authorization_endpoint",
  "jwks_uri",
  "response_types_supported",
  "subject_types_supported",
  "id_token_signing_alg_values_supported",
];

const ENDPOINTS = [
  "authorization_endpoint",
  "jwks_uri",
  "token_endpoint",
  "userinfo_endpoint",
  "registration_endpoint",
  "end_session_endpoint",
  "check_session_iframe",
];

const URLS = ["issuer", ...ENDPOINTS, "service_documentation", "op_policy_uri", "op_tos_uri"];

const isUrl = (value: unknown): boolean =>
  typeof value === "string" && /^https?:\/\//i.test(value) && URL.canParse(value);

/** @noRailsEquivalent PERMANENT */
export class ConfigResponse {
  readonly raw: Record<string, unknown>;
  readonly expectedIssuer: string;
  readonly issuer: string;
  readonly authorizationEndpoint: string;
  readonly tokenEndpoint: string | null;
  readonly userinfoEndpoint: string | null;
  readonly jwksUri: string;
  readonly endSessionEndpoint: string | null;

  /** @noRailsEquivalent PERMANENT */
  constructor(hash: AuthorizationServer, expectedIssuer: string) {
    this.raw = hash;
    this.expectedIssuer = expectedIssuer;
    this.issuer = hash.issuer;
    this.authorizationEndpoint = hash.authorization_endpoint!;
    this.tokenEndpoint = hash.token_endpoint ?? null;
    this.userinfoEndpoint = hash.userinfo_endpoint ?? null;
    this.jwksUri = hash.jwks_uri!;
    this.endSessionEndpoint = (hash.end_session_endpoint as string | undefined) ?? null;
  }

  /** @noRailsEquivalent PERMANENT */
  validateBang(): void {
    const errors = [
      ...REQUIRED.filter((key) => isBlank(this.raw[key])).map((key) => `${key} can't be blank`),
      ...URLS.filter((key) => !isBlank(this.raw[key]) && !isUrl(this.raw[key])).map(
        (key) => `${key} is not a valid URL`,
      ),
    ];
    if (this.issuer !== this.expectedIssuer) errors.push("issuer mismatch");
    if (/^https:/i.test(this.expectedIssuer)) {
      for (const key of ENDPOINTS) {
        const value = this.raw[key];
        if (isUrl(value) && !/^https:/i.test(value as string)) errors.push(`${key} is not https`);
      }
    }
    if (errors.length > 0) throw new DiscoveryFailed(errors.join(" and "));
  }

  /** @noRailsEquivalent PERMANENT */
  async jwks(): Promise<Set> {
    const { body } = await httpClient.get(this.jwksUri);
    return new Set(isPlainHash(body) ? body.keys : null);
  }
}

/** @noRailsEquivalent PERMANENT */
export const Config = {
  async discoverBang(identifier: string): Promise<ConfigResponse> {
    if (!isUrl(identifier)) throw new DiscoveryFailed(`"${identifier}" is not a valid issuer URL`);
    const url = new URL(identifier);
    const { status, body } = await request((options) => discoveryRequest(url, options));
    if (status !== 200) throw new DiscoveryFailed(`Discovery answered with HTTP status ${status}`);
    let hash: AuthorizationServer;
    try {
      hash = await processDiscoveryResponse(url, Response.json(body));
    } catch (e) {
      if (!(e instanceof globalThis.Error)) throw e;
      throw new DiscoveryFailed(e.message);
    }
    const response = new ConfigResponse(hash, identifier);
    response.validateBang();
    return response;
  },
};
