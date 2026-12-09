import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Manager, type Proxy } from "@blazetrails/warden";

Manager.afterSetUser(
  { except: "fetch" },
  async (
    record: { resetFailedAttemptsBang(): Promise<unknown> } | null,
    warden: Proxy,
    options: Record<string, unknown>,
  ) => {
    if (
      rbObjRespondTo(record, "resetFailedAttemptsBang") &&
      (await warden.isAuthenticated(options.scope))
    ) {
      await record!.resetFailedAttemptsBang();
    }
  },
);
