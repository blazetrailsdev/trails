import { isPresent, presence, underscore } from "@blazetrails/activesupport";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { rbFSend, rbModName, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { Devise } from "../namespaces.js";
import { Base } from "./base.js";

type Keys = string[] | Record<string, boolean>;

interface Resource {
  isValidForAuthentication(block?: () => unknown): unknown;
  unauthenticatedMessage(): unknown;
  rememberMe?: unknown;
}

interface AuthenticatableModel {
  skipSessionStorage: string[];
  authenticationKeys: Keys;
  requestKeys: Keys;
  httpAuthenticationKey: string | null;
  isHttpAuthenticatable(strategy: string): boolean;
  isParamsAuthenticatable(strategy: string): boolean;
}

export class Authenticatable extends Base {
  authenticationHash: Record<string, unknown> | null = null;
  authenticationType: string | null = null;
  password: unknown = null;

  /** @internal */
  private _authenticationKeys?: Keys;
  /** @internal */
  private _httpAuthenticationKey?: string | null;
  /** @internal */
  private _requestKeys?: Keys;
  /** @internal */
  private _authenticatableName?: string;

  override isStore(): boolean {
    return (
      super.isStore() &&
      !(this.mapping().to as unknown as AuthenticatableModel).skipSessionStorage.includes(
        this.authenticationType!,
      )
    );
  }

  override isValid(): boolean {
    return this.isValidForParamsAuth() || this.isValidForHttpAuth();
  }

  isCleanUpCsrf(): boolean {
    return true;
  }

  /** @internal */
  protected async validate(
    resource: Resource | null | false,
    block?: () => unknown,
  ): Promise<boolean> {
    const result = rtest(resource) && (await resource.isValidForAuthentication(block));

    if (rtest(result)) {
      return true;
    } else {
      if (rtest(resource)) {
        this.failBang(resource.unauthenticatedMessage());
      }
      return false;
    }
  }

  /** @internal */
  protected rememberMe(resource: Resource): void {
    if (rbObjRespondTo(resource, "rememberMe=")) resource.rememberMe = this.isRememberMe();
  }

  /** @internal */
  protected isRememberMe(): boolean {
    return this.isValidParams() && Devise.TRUE_VALUES.includes(this.paramsAuthHash()["rememberMe"]);
  }

  /** @internal */
  protected isValidForHttpAuth(): boolean {
    return (
      this.isHttpAuthenticatable() &&
      (this.request() as { authorization?: string }).authorization != null &&
      this.withAuthenticationHash("httpAuth", this.httpAuthHash())
    );
  }

  /** @internal */
  protected isValidForParamsAuth(): boolean {
    return (
      this.isParamsAuthenticatable() &&
      this.isValidParamsRequest() &&
      this.isValidParams() &&
      this.withAuthenticationHash("paramsAuth", this.paramsAuthHash())
    );
  }

  /** @internal */
  protected isHttpAuthenticatable(): boolean {
    return (this.mapping().to as unknown as AuthenticatableModel).isHttpAuthenticatable(
      this.authenticatableName(),
    );
  }

  /** @internal */
  protected isParamsAuthenticatable(): boolean {
    return (this.mapping().to as unknown as AuthenticatableModel).isParamsAuthenticatable(
      this.authenticatableName(),
    );
  }

  /** @internal */
  protected paramsAuthHash(): Record<string, unknown> {
    return this.params()[this.scope!] as Record<string, unknown>;
  }

  /** @internal */
  protected httpAuthHash(): Record<string, unknown> {
    const keys = [this.httpAuthenticationKey(), "password"];
    const credentials = this.decodeCredentials();
    return Object.fromEntries(keys.map((key, i) => [key, credentials[i] ?? null]));
  }

  /** @internal */
  protected isValidParamsRequest(): boolean {
    return rtest(this.env["devise.allow_params_authentication"]);
  }

  /** @internal */
  protected isValidParams(): boolean {
    const hash = this.paramsAuthHash();
    return hash != null && typeof hash === "object" && !Array.isArray(hash);
  }

  /** @internal */
  protected isValidPassword(): boolean {
    return isPresent(this.password);
  }

  /** @internal */
  protected decodeCredentials(): string[] {
    const authorization = (this.request() as { authorization?: string }).authorization;
    const match = authorization == null ? null : /^Basic (.*)/ims.exec(authorization);
    if (match == null) return [];
    return stringSplit(new TextDecoder().decode(Base64.decode64(match[1])), /:/, 2);
  }

  /** @internal */
  protected withAuthenticationHash(authType: string, authValues: Record<string, unknown>): boolean {
    [this.authenticationHash, this.authenticationType] = [{}, authType];
    this.password = authValues["password"];

    return (
      this.parseAuthenticationKeyValues(authValues, this.authenticationKeys()) &&
      this.parseAuthenticationKeyValues(this.requestValues(), this.requestKeys())
    );
  }

  /** @internal */
  protected authenticationKeys(): Keys {
    return (this._authenticationKeys ??= (
      this.mapping().to as unknown as AuthenticatableModel
    ).authenticationKeys);
  }

  /** @internal */
  protected httpAuthenticationKey(): string {
    return (this._httpAuthenticationKey ??=
      (this.mapping().to as unknown as AuthenticatableModel).httpAuthenticationKey ??
      (() => {
        const authenticationKeys = this.authenticationKeys();
        if (Array.isArray(authenticationKeys)) return authenticationKeys[0];
        else return Object.keys(authenticationKeys)[0];
      })());
  }

  /** @internal */
  protected requestKeys(): Keys {
    return (this._requestKeys ??= (
      this.mapping().to as unknown as AuthenticatableModel
    ).requestKeys);
  }

  /** @internal */
  protected requestValues(): Record<string, unknown> {
    const requestKeys = this.requestKeys();
    const keys = Array.isArray(requestKeys) ? requestKeys : Object.keys(requestKeys);
    const values = keys.map((k) => rbFSend(this.request(), k));
    return Object.fromEntries(keys.map((key, i) => [key, values[i]]));
  }

  /** @internal */
  protected parseAuthenticationKeyValues(hash: Record<string, unknown>, keys: Keys): boolean {
    const pairs: [string, boolean | undefined][] = Array.isArray(keys)
      ? keys.map((key) => [key, undefined])
      : Object.entries(keys);
    for (const [key, enforce] of pairs) {
      const value = presence(hash[key]);
      if (rtest(value)) {
        this.authenticationHash![key] = value;
      } else {
        if (enforce !== false) return false;
      }
    }
    return true;
  }

  /** @internal */
  protected authenticatableName(): string {
    return (this._authenticatableName ??= underscore(
      rbModName(this.constructor)!.split("::").at(-1)!,
    ).replace("_authenticatable", ""));
  }
}

Devise.Strategies.Authenticatable = Authenticatable;
