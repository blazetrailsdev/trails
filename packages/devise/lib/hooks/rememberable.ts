import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { Manager, type Proxy as WardenProxy } from "@blazetrails/warden";
import { Proxy } from "./proxy.js";

Manager.afterSetUser(
  { except: "fetch" },
  async (
    record: { rememberMe?: unknown } | null,
    warden: WardenProxy,
    options: Record<string, unknown>,
  ) => {
    const scope = options.scope;
    if (
      rbObjRespondTo(record, "rememberMe") &&
      options.store !== false &&
      rtest(record!.rememberMe) &&
      (await warden.isAuthenticated(scope))
    ) {
      await new Proxy(warden).rememberMe(record as never);
    }
  },
);
