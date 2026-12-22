import { isPresent } from "@blazetrails/activesupport";
import "@blazetrails/devise";
import { Authenticatable } from "@blazetrails/devise/strategies/authenticatable.js";
import { fetch, hashDelete } from "@blazetrails/ruby-compat/hash";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Strategies } from "@blazetrails/warden";
import { Devise } from "../namespaces.js";
import "../passwordless/login-token.js";

interface Resource {
  isValidForAuthentication(block?: () => unknown): unknown;
  unauthenticatedMessage(): unknown;
  afterMagicLinkAuthentication(): unknown;
}

interface MagicLinkAuthenticatableModel {
  decodePasswordlessToken(
    token: unknown,
    resourceClass: unknown,
  ): Promise<[Resource | null, Record<string, unknown>]>;
}

export class MagicLinkAuthenticatable extends Authenticatable {
  token: unknown = null;

  override isValidForHttpAuth(): boolean {
    return super.isValidForHttpAuth() && isPresent(this.httpAuthHash()["token"]);
  }

  override isValidForParamsAuth(): boolean {
    return super.isValidForParamsAuth() && isPresent(this.paramsAuthHash()["token"]);
  }

  async authenticateBang(): Promise<void> {
    const resourceClass = this.mapping().to as unknown as MagicLinkAuthenticatableModel;

    let resource: Resource | null;
    let extra: Record<string, unknown>;
    try {
      [resource, extra] = await resourceClass.decodePasswordlessToken(this.token, resourceClass);
    } catch (e) {
      if (!(e instanceof Devise.Passwordless.InvalidOrExpiredTokenError)) throw e;
      this.failBang(":magic_link_invalid");
      return;
    }

    if (await this.validate(resource)) {
      this.rememberMe(resource!);
      await resource!.afterMagicLinkAuthentication();
      this.env["warden.magic_link_extra"] = hashDelete(
        fetch(extra, "data", {}) as Record<string, unknown>,
        "extra",
      );
      this.successBang(resource);
    } else {
      this.failBang(":magic_link_invalid");
    }
  }

  /** @internal */
  protected override withAuthenticationHash(
    authType: string,
    authValues: Record<string, unknown>,
  ): boolean {
    [this.authenticationHash, this.authenticationType] = [{}, authType];
    this.token = authValues["token"];

    return (
      this.parseAuthenticationKeyValues(authValues, this.authenticationKeys()) &&
      this.parseAuthenticationKeyValues(this.requestValues(), this.requestKeys())
    );
  }
}

constSet(Devise.Strategies, "MagicLinkAuthenticatable", MagicLinkAuthenticatable);

Strategies.add("magicLinkAuthenticatable", MagicLinkAuthenticatable);
