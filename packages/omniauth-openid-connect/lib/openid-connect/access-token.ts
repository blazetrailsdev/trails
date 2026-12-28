import {
  customFetch,
  processUserInfoResponse,
  skipSubjectCheck,
  userInfoRequest,
  type AuthorizationServer,
} from "oauth4webapi";
import { isPlainHash, rtest } from "@blazetrails/ruby-compat/object";
import { attrMissingBang } from "../attr-required.js";
import { JsonJWT } from "../json-jwt/jwt.js";
import type { Client } from "./client.js";
import { BadRequest, Exception, Forbidden, HttpError, Unauthorized } from "./exception.js";
import { request } from "./http-client.js";
import { IdToken } from "./id-token.js";
import { UserInfo } from "./user-info.js";

/** @noRailsEquivalent PERMANENT */
export interface AccessTokenAttributes {
  client: Client;
  access_token: string;
  id_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
  scope?: unknown;
}

/** @noRailsEquivalent PERMANENT */
export class AccessToken {
  readonly client: Client;
  readonly accessToken: string;
  readonly idToken: unknown;
  readonly refreshToken: unknown;
  readonly expiresIn: unknown;
  readonly scope: unknown;

  /** @noRailsEquivalent PERMANENT */
  constructor(attributes: AccessTokenAttributes) {
    const { client, access_token } = attributes;
    attrMissingBang({ access_token, client });
    this.client = client;
    this.accessToken = access_token;
    this.idToken = attributes.id_token ?? null;
    this.refreshToken = attributes.refresh_token ?? null;
    this.expiresIn = attributes.expires_in ?? null;
    this.scope = attributes.scope ?? null;
  }

  /** @noRailsEquivalent PERMANENT */
  async userinfoBang(): Promise<UserInfo> {
    const userinfoEndpoint = this.client.userinfoUri();
    const as: AuthorizationServer = {
      issuer: userinfoEndpoint,
      userinfo_endpoint: userinfoEndpoint,
    };
    const client = { client_id: String(this.client.identifier) };
    const { status, body } = await request((options) =>
      userInfoRequest(as, client, this.accessToken, {
        ...options,
        [customFetch]: (url, init) =>
          fetch(url, { ...init, headers: { ...init.headers, accept: "application/json" } }),
      }),
    );
    if (status === 400) throw new BadRequest(status, "API Access Failed");
    if (status === 401) throw new Unauthorized(status, "Access Token Invalid or Expired");
    if (status === 403) throw new Forbidden(status, "Insufficient Scope");
    if (status !== 200) throw new HttpError(status, "Unknown HttpError");
    if (!isPlainHash(body)) throw new Exception("The user info response is not a JSON object");

    const expectedSubject = rtest(this.idToken)
      ? new IdToken(JsonJWT.decode(this.idToken, "skip_verification")).sub
      : skipSubjectCheck;
    try {
      return new UserInfo(
        await processUserInfoResponse(as, client, expectedSubject, Response.json(body)),
      );
    } catch (e) {
      if (!(e instanceof globalThis.Error)) throw e;
      throw new Exception(`Invalid user info response: ${e.message}`);
    }
  }
}
