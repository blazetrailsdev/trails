import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { Manager, Strategies, type Proxy } from "@blazetrails/warden";
import type { Everything } from "../../app/models/everything.ts";

const isOneOf = (strategy: unknown, ...names: string[]) =>
  names.some((name) => {
    const klass = Strategies.get(name);
    return klass != null && strategy instanceof klass;
  });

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
