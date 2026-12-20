import { Hash, hashAref } from "@blazetrails/ruby-compat/hash";
import { defineModule } from "@blazetrails/ruby-compat/include";
import { isPlainHash, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { expect } from "vitest";

/** @noRailsEquivalent PERMANENT */
export interface StrategyMacrosHost {
  it(description: string, block: () => unknown): unknown;
  lastRequest(): { env: Record<string, unknown> };
}

function setsAnAuthHash(this: StrategyMacrosHost): void {
  this.it("sets an auth hash", () => {
    const auth = this.lastRequest().env["omniauth.auth"];
    expect(isPlainHash(auth) || auth instanceof Hash).toBe(true);
  });
}

function setsProviderTo(this: StrategyMacrosHost, provider: unknown): void {
  this.it(`sets the provider to ${rbObjAsString(provider)}`, () => {
    expect(hashAref(this.lastRequest().env["omniauth.auth"] ?? {}, "provider") ?? null).toEqual(
      provider,
    );
  });
}

function setsUidTo(this: StrategyMacrosHost, uid: unknown): void {
  this.it(`sets the UID to ${rbObjAsString(uid)}`, () => {
    expect(hashAref(this.lastRequest().env["omniauth.auth"] ?? {}, "uid") ?? null).toEqual(uid);
  });
}

function setsUserInfoTo(this: StrategyMacrosHost, userInfo: unknown): void {
  this.it(`sets the user_info to ${rbObjAsString(userInfo)}`, () => {
    expect(hashAref(this.lastRequest().env["omniauth.auth"] ?? {}, "user_info") ?? null).toEqual(
      userInfo,
    );
  });
}

export const StrategyMacros = defineModule({
  setsAnAuthHash,
  setsProviderTo,
  setsUidTo,
  setsUserInfoTo,
});
