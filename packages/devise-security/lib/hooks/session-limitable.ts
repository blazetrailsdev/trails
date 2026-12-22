import { Devise } from "@blazetrails/devise";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { rbInspect, rtest } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import { Manager, type Proxy } from "@blazetrails/warden";

interface SessionLimitable {
  deviseModules: string[];
  unique_session_id: string | null;
  isSkipSessionLimitable(): unknown;
  updateUniqueSessionIdBang(uniqueSessionId: string): Promise<unknown>;
}

Manager.afterSetUser(
  { except: "fetch" },
  async (record: SessionLimitable, warden: Proxy, options: Record<string, unknown>) => {
    if (
      record.deviseModules.includes("sessionLimitable") &&
      (await warden.isAuthenticated(options.scope)) &&
      !rtest(record.isSkipSessionLimitable())
    ) {
      if (!rtest(options.skipSessionLimitable)) {
        const uniqueSessionId = Devise.friendlyToken();
        hashAset(
          await warden.session(options.scope as string),
          "unique_session_id",
          uniqueSessionId,
        );
        await record.updateUniqueSessionIdBang(uniqueSessionId);
      } else {
        hashAset(
          await warden.session(options.scope as string),
          "devise.skip_session_limitable",
          true,
        );
      }
    }
  },
);

Manager.afterSetUser(
  { only: "fetch" },
  async (record: SessionLimitable, warden: Proxy, options: Record<string, unknown>) => {
    const scope = options.scope as string;

    if (
      record.deviseModules.includes("sessionLimitable") &&
      (await warden.isAuthenticated(scope)) &&
      options.store !== false
    ) {
      const session = await warden.session(scope);
      if (
        record.unique_session_id !== hashAref(session, "unique_session_id") &&
        !rtest(record.isSkipSessionLimitable()) &&
        !rtest(hashAref(session, "devise.skip_session_limitable"))
      ) {
        Trails.logger!.warn(
          null,
          () =>
            "[devise-security][session_limitable] session id mismatch: " +
            `expected=${rbInspect(record.unique_session_id)} ` +
            `actual=${rbInspect(hashAref(session, "unique_session_id"))}`,
        );
        await (warden.rawSession() as { clear(): unknown }).clear();
        await warden.logout(scope);
        kernelThrow("warden", { scope, message: ":session_limited" });
      }
    }
  },
);
