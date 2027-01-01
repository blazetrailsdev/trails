import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { Manager, Strategies, type Proxy } from "@blazetrails/warden";
import type { Everything } from "../../app/models/everything.ts";

const isOneOf = (strategy: unknown, ...names: string[]) =>
  names.some((name) => strategy instanceof (Strategies.get(name) as never));

/**
 * For an account with a second factor, refuses any sign-in that did not ask for it: a magic link,
 * OmniAuth, an invitation, and the app's own `signIn`. It runs before the gems' hooks, one of which
 * ends the account's sessions in other browsers.
 */
Manager.prependAfterSetUser(
  { except: "fetch", scope: "everything" },
  async (everything: Everything, warden: Proxy, { scope }: { scope: string }) => {
    if (!(await everything.hasSecondFactor())) return;
    const strategy = warden.winningStrategies[scope];
    const isProved =
      isOneOf(
        strategy,
        "webauthnTwoFactorAuthenticatable",
        "passkeyAuthenticatable",
        "rememberable",
      ) ||
      (everything.otp_required_for_login &&
        isOneOf(strategy, "twoFactorAuthenticatable", "twoFactorBackupable"));
    if (isProved && strategy.isSuccessful() && strategy.user === everything) return;

    everything.isRefused = true;
    await warden.logout(scope);
    kernelThrow("warden", { scope, message: ":second_factor_required" });
  },
);
