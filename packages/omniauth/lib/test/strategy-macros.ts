import { Hash, hashAref } from "@blazetrails/ruby-compat/hash";
import { isPlainHash, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { expect } from "vitest";

/** @noRailsEquivalent PERMANENT */
export interface StrategyMacrosHost {
  it(description: string, block: () => unknown): unknown;
  lastRequest(): { env: Record<string, unknown> };
}

export const StrategyMacros = {
  setsAnAuthHash(this: StrategyMacrosHost): void {
    this.it("sets an auth hash", () => {
      const auth = this.lastRequest().env["omniauth.auth"];
      expect(isPlainHash(auth) || auth instanceof Hash).toBe(true);
    });
  },

  setsProviderTo(this: StrategyMacrosHost, provider: unknown): void {
    this.it(`sets the provider to ${rbObjAsString(provider)}`, () => {
      expect(hashAref(this.lastRequest().env["omniauth.auth"] ?? {}, "provider") ?? null).toEqual(
        provider,
      );
    });
  },

  setsUidTo(this: StrategyMacrosHost, uid: unknown): void {
    this.it(`sets the UID to ${rbObjAsString(uid)}`, () => {
      expect(hashAref(this.lastRequest().env["omniauth.auth"] ?? {}, "uid") ?? null).toEqual(uid);
    });
  },

  setsUserInfoTo(this: StrategyMacrosHost, userInfo: unknown): void {
    this.it(`sets the user_info to ${rbObjAsString(userInfo)}`, () => {
      expect(hashAref(this.lastRequest().env["omniauth.auth"] ?? {}, "user_info") ?? null).toEqual(
        userInfo,
      );
    });
  },
};
