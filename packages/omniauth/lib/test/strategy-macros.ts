import { Hash, hashAref } from "@blazetrails/ruby-compat/hash";
import { isPlainHash, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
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
      expect(
        rbEqual(
          hashAref(this.lastRequest().env["omniauth.auth"] ?? {}, "provider") ?? null,
          provider,
        ),
      ).toBe(true);
    });
  },

  setsUidTo(this: StrategyMacrosHost, uid: unknown): void {
    this.it(`sets the UID to ${rbObjAsString(uid)}`, () => {
      expect(
        rbEqual(hashAref(this.lastRequest().env["omniauth.auth"] ?? {}, "uid") ?? null, uid),
      ).toBe(true);
    });
  },

  setsUserInfoTo(this: StrategyMacrosHost, userInfo: unknown): void {
    this.it(`sets the user_info to ${rbObjAsString(userInfo)}`, () => {
      expect(
        rbEqual(
          hashAref(this.lastRequest().env["omniauth.auth"] ?? {}, "user_info") ?? null,
          userInfo,
        ),
      ).toBe(true);
    });
  },
};
