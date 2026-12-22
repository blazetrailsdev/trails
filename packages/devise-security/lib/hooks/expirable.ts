import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { Manager, type Proxy } from "@blazetrails/warden";

interface Expirable {
  isActiveForAuthentication(): unknown;
  updateLastActivityBang(): Promise<unknown>;
}

Manager.afterSetUser(
  async (record: Expirable | null, warden: Proxy, options: Record<string, unknown>) => {
    if (
      record != null &&
      rbObjRespondTo(record, "isActiveForAuthentication") &&
      rtest(await record.isActiveForAuthentication()) &&
      (await warden.isAuthenticated(options.scope)) &&
      rbObjRespondTo(record, "updateLastActivityBang")
    ) {
      await record.updateLastActivityBang();
    }
  },
);
