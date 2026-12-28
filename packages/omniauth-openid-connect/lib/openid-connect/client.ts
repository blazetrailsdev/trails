import { processGenericTokenEndpointResponse } from "oauth4webapi";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { isPlainHash, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Client as OAuth2Client } from "../rack-oauth2/client.js";
import { AccessToken } from "./access-token.js";
import { Exception } from "./exception.js";

/** @noRailsEquivalent PERMANENT */
export class Client extends OAuth2Client<AccessToken> {
  userinfoEndpoint: unknown;

  /** @noRailsEquivalent PERMANENT */
  constructor(attributes: object) {
    super(attributes);
    this.userinfoEndpoint = this.attribute(attributes, "userinfoEndpoint") ?? "/userinfo";
  }

  override authorizationUri(params: Record<string, unknown> = {}): string {
    return super.authorizationUri({
      ...params,
      scope: this.setupRequiredScope(params.scope),
      prompt: rbFArray(params.prompt).join(" "),
    });
  }

  /** @noRailsEquivalent PERMANENT */
  userinfoUri(): string {
    return this.absoluteUriFor(this.userinfoEndpoint);
  }

  private setupRequiredScope(scopes: unknown): string[] {
    const scope = rbFArray(scopes).join(" ").split(/\s+/).filter(Boolean);
    if (!scope.includes("openid")) scope.push("openid");
    return scope;
  }

  protected override async handleSuccessResponse(body: unknown): Promise<AccessToken> {
    if (!isPlainHash(body)) throw new Exception("The token response is not a JSON object");
    const tokenType = rbObjAsString(body.token_type).toLowerCase();
    if (tokenType !== "bearer") throw new Exception(`Unexpected Token Type: ${tokenType}`);

    const { id_token, refresh_token, expires_in, ...rest } = body;
    const response = Response.json(
      Object.fromEntries(Object.entries(rest).filter(([, value]) => value != null)),
    );
    const client = { client_id: String(this.identifier) };
    try {
      const token = await processGenericTokenEndpointResponse(
        this.authorizationServer(),
        client,
        response,
      );
      return new AccessToken({
        access_token: token.access_token,
        id_token,
        refresh_token,
        expires_in,
        scope: token.scope,
        client: this,
      });
    } catch (e) {
      if (!(e instanceof globalThis.Error)) throw e;
      throw new Exception(`Invalid token response: ${e.message}`);
    }
  }
}
