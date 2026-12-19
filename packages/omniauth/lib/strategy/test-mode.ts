import { Exception } from "@blazetrails/ruby-compat/exception";
import { hashAset, hashDelete } from "@blazetrails/ruby-compat/hash";
import { TopLevel, rtest } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type { Options } from "../strategy.js";

/** @noRailsEquivalent PERMANENT */
export interface TestModeHost {
  env: Record<string, unknown>;
  options: Options;
  session(): object;
  name(): string;
  isRequestCall(): boolean;
  isOnCallbackPath(): boolean;
  callAppBang(): Promise<unknown>;
  handlePhaseError(e: unknown): Promise<unknown>;
  mockRequestCall(): Promise<unknown>;
  mockCallbackCall(): Promise<unknown>;
  setupPhase(): Promise<unknown>;
  runHook(name: string): Promise<unknown>;
  omniauthParams(): unknown;
  storeOrigin(): Promise<unknown>;
  redirect(uri: unknown): unknown;
  callbackUrl(): string;
  failBang(messageKey: string, exception?: unknown): Promise<unknown>;
}

export const TestMode = {
  async mockCallBang(this: TestModeHost, ..._args: unknown[]): Promise<unknown> {
    try {
      if (this.isRequestCall()) {
        return await this.mockRequestCall();
      } else if (this.isOnCallbackPath()) {
        return await this.mockCallbackCall();
      } else {
        return await this.callAppBang();
      }
    } catch (e) {
      if (e instanceof Exception && !(e instanceof StandardError)) throw e;
      return await this.handlePhaseError(e);
    }
  },

  async mockRequestCall(this: TestModeHost): Promise<unknown> {
    await this.setupPhase();

    await this.runHook("requestValidationPhase");

    await hashAset(this.session(), "omniauth.params", this.omniauthParams());

    await this.runHook("beforeRequestPhase");

    if (rtest(this.options.originParam)) await this.storeOrigin();

    const result = await this.redirect(this.callbackUrl());

    await this.runHook("afterRequestPhase");
    return result;
  },

  async mockCallbackCall(this: TestModeHost): Promise<unknown> {
    await this.setupPhase();

    const origin = await hashDelete(this.session(), "omniauth.origin");
    if (!rtest(this.env["omniauth.origin"])) this.env["omniauth.origin"] = origin;
    if (this.env["omniauth.origin"] === "") this.env["omniauth.origin"] = null;
    const params = await hashDelete(this.session(), "omniauth.params");
    this.env["omniauth.params"] = rtest(params) ? params : {};

    const mockedAuth = TopLevel.OmniAuth!.mockAuthFor(this.name()) as unknown;
    if (typeof mockedAuth !== "string") this.env["omniauth.auth"] = mockedAuth;
    await this.runHook("beforeCallbackPhase");
    return typeof mockedAuth === "string"
      ? await this.failBang(mockedAuth)
      : await this.callAppBang();
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TestMode, null, "OmniAuth::Strategy::TestMode"]]);
