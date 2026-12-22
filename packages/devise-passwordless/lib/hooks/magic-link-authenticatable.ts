import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { Manager, type Proxy } from "@blazetrails/warden";
import { MagicLinkAuthenticatable } from "../strategies/magic-link-authenticatable.js";

interface Activatable {
  isActiveForMagicLinkAuthentication(): unknown;
  magicLinkInactiveMessage(): unknown;
}

Manager.afterSetUser(
  async (record: Activatable | null, warden: Proxy, options: Record<string, unknown>) => {
    if (
      record != null &&
      rbObjRespondTo(record, "isActiveForMagicLinkAuthentication") &&
      !rtest(record.isActiveForMagicLinkAuthentication()) &&
      warden.winningStrategy instanceof MagicLinkAuthenticatable
    ) {
      const scope = options.scope as string;
      await warden.logout(scope);
      kernelThrow("warden", { scope: scope, message: record.magicLinkInactiveMessage() });
    }
  },
);
