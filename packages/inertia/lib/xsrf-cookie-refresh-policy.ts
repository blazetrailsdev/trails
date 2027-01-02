import { ActionController, type Request } from "@blazetrails/actionpack";
import { isBlank } from "@blazetrails/activesupport";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { Controller } from "./base-prop.js";
import type { Configuration } from "./configuration.js";

export class XsrfCookieRefreshPolicy {
  /** @internal */
  private _controller: Controller;
  /** @internal */
  private _request: Request;
  /** @internal */
  private _csrfTokenEnvKey?: string | null;

  static isSkip(controller: Controller): Promise<boolean> {
    return new this(controller).isSkip();
  }

  constructor(controller: Controller) {
    this._controller = controller;
    this._request = controller.request;
  }

  async isSkip(): Promise<boolean> {
    if (this.configuration().xsrfCookieRefresh !== ":lazy") return false;
    if (!(this._request.isGet() || this._request.isHead())) return false;

    const cookies = this._request.cookies as Record<string, string>;
    const cookie = cookies["XSRF-TOKEN"];
    if (isBlank(cookie)) return false;

    if (!this.isCanValidateWithoutLoadingSession()) return true;

    return this.isValidForSession(cookie);
  }

  /** @internal */
  private configuration(): Configuration {
    return this._controller.inertiaConfiguration();
  }

  /** @internal */
  private isCanValidateWithoutLoadingSession(): boolean {
    return (
      this.isCsrfTokenLoadedInEnv() ||
      (rbObjRespondTo(this._request.session, "isLoaded") && this._request.session.isLoaded())
    );
  }

  /** @internal */
  private async isValidForSession(cookie: string): Promise<boolean> {
    const csrfTokenWasLoaded = this.isCsrfTokenLoadedInEnv();
    try {
      return await (
        this._controller as unknown as {
          isValidAuthenticityToken(session: unknown, token: string): Promise<boolean>;
        }
      ).isValidAuthenticityToken(this._request.session, cookie);
    } finally {
      const key = this.csrfTokenEnvKey();
      if (key != null && !csrfTokenWasLoaded) delete this._request.env[key];
    }
  }

  /** @internal */
  private isCsrfTokenLoadedInEnv(): boolean {
    const key = this.csrfTokenEnvKey();
    return key != null && Object.hasOwn(this._request.env, key);
  }

  /** @internal */
  private csrfTokenEnvKey(): string | null {
    if (this._csrfTokenEnvKey !== undefined) return this._csrfTokenEnvKey;

    return (this._csrfTokenEnvKey = constDefined(
      ActionController.RequestForgeryProtection,
      "CSRF_TOKEN",
      false,
    )
      ? (constGet(ActionController.RequestForgeryProtection, "CSRF_TOKEN") as string)
      : null);
  }
}
