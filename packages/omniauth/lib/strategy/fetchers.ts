import { update } from "@blazetrails/ruby-compat/hash";
import { rbProcCall, rtest } from "@blazetrails/ruby-compat/object";
import { AuthHash } from "../auth-hash.js";
import type { Options } from "../strategy.js";
import type { ClassMethodsHost } from "./class-methods.js";

/** @noRailsEquivalent PERMANENT */
export interface FetchersHost {
  constructor: ClassMethodsHost;
  options: Options;
  name(): string;
  uid(): Promise<unknown>;
  info(): Promise<Record<string, unknown>>;
  credentials(): Promise<Record<string, unknown>>;
  extra(): Promise<Record<string, unknown>>;
  isSkipInfo(): Promise<unknown>;
  mergeStack(stack: unknown[]): Record<string, unknown>;
}

export const Fetchers = {
  async uid(this: FetchersHost): Promise<unknown> {
    return (await this.constructor.uidStack(this)).at(-1) ?? null;
  },

  async info(this: FetchersHost): Promise<Record<string, unknown>> {
    return this.mergeStack(await this.constructor.infoStack(this));
  },

  async credentials(this: FetchersHost): Promise<Record<string, unknown>> {
    return this.mergeStack(await this.constructor.credentialsStack(this));
  },

  async extra(this: FetchersHost): Promise<Record<string, unknown>> {
    return this.mergeStack(await this.constructor.extraStack(this));
  },

  async authHash(this: FetchersHost): Promise<AuthHash> {
    const credentialsData = await this.credentials();
    const extraData = await this.extra();
    const auth = new AuthHash({ provider: this.name(), uid: await this.uid() });
    if (!rtest(await this.isSkipInfo())) auth.info = await this.info();
    if (rtest(credentialsData)) auth.credentials = credentialsData;
    if (rtest(extraData)) auth.extra = extraData;
    return auth;
  },

  async isSkipInfo(this: FetchersHost): Promise<unknown> {
    if (!this.options.isSkipInfo) return false;
    if (typeof this.options.skipInfo !== "function") return true;

    return await rbProcCall(this.options.skipInfo, await this.uid());
  },

  /** @internal */
  mergeStack(stack: unknown[]): Record<string, unknown> {
    const merged: Record<string, unknown> = {};
    stack.forEach((hash) => update(merged, hash as Record<string, unknown> | Map<string, unknown>));
    return merged;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Fetchers, null, "OmniAuth::Strategy::Fetchers"]]);
