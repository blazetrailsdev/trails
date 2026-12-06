import { Utils } from "@blazetrails/rack";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import type { Errors } from "../errors.js";
import { Common, type CommonHost } from "../mixins/common.js";
import type { Proxy } from "../proxy.js";
import { Strategies } from "../strategies.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Base extends Included<typeof Common>, CommonHost {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Base {
  user: unknown = null;
  message: unknown = null;
  result: string | null;
  customResponse: unknown = null;
  readonly env: Record<string, unknown>;
  readonly scope: string | null;
  status: number | null;
  /** @internal */
  protected _headers: Record<string, string>;
  /** @internal */
  protected _halted: boolean;
  /** @internal */
  protected _performed: boolean;

  constructor(env: Record<string, unknown>, scope: string | null = null) {
    [this.env, this.scope] = [env, scope];
    [this.status, this._headers] = [null, {}];
    [this._halted, this._performed] = [false, false];
    this.result = null;
  }

  /** @internal */
  async _runBang(): Promise<this> {
    this._performed = true;
    await (this as unknown as { authenticateBang(): unknown }).authenticateBang();
    return this;
  }

  isPerformed(): boolean {
    return this._performed;
  }

  clearBang(): boolean {
    return (this._performed = false);
  }

  isValid(): boolean {
    return true;
  }

  headers(header: Record<string, string> = {}): Record<string, string> {
    this._headers ??= {};
    Object.assign(this._headers, header);
    return this._headers;
  }

  errors(): Errors {
    return (this.env["warden"] as Proxy).errors();
  }

  haltBang(): boolean {
    return (this._halted = true);
  }

  isHalted(): boolean {
    return !!this._halted;
  }

  isStore(): boolean {
    return true;
  }

  pass(): void {}

  isSuccessful(): boolean {
    return this.result === "success" && this.user != null;
  }

  successBang(user: unknown, message: unknown = null): string {
    this.haltBang();
    this.user = user;
    this.message = message;
    return (this.result = "success");
  }

  failBang(message: unknown = "Failed to Login"): string {
    this.haltBang();
    this.message = message;
    return (this.result = "failure");
  }

  fail(message: unknown = "Failed to Login"): string {
    this.message = message;
    return (this.result = "failure");
  }

  redirectBang(
    url: string,
    params: Record<string, string | string[] | null> = {},
    opts: Record<string, unknown> = {},
  ): string {
    this.haltBang();
    this.status = opts.permanent != null && opts.permanent !== false ? 301 : 302;
    this.headers()["Location"] = url;
    if (Object.keys(params).length !== 0) {
      this.headers()["Location"] += "?" + Utils.buildQuery(params);
    }
    this.headers()["Content-Type"] = (
      opts.contentType != null && opts.contentType !== false ? opts.contentType : "text/plain"
    ) as string;

    this.message =
      opts.message != null && opts.message !== false
        ? opts.message
        : `You are being redirected to ${this.headers()["Location"]}`;
    this.result = "redirect";

    return this.headers()["Location"];
  }

  customBang(response: unknown): string {
    this.haltBang();
    this.customResponse = response;
    return (this.result = "custom");
  }
}

include(Base, Common);

Strategies.Base = Base;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Base, null, "Warden::Strategies::Base"]]);
