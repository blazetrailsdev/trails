import { I18n } from "@blazetrails/activesupport";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { Manager, type Proxy } from "@blazetrails/warden";

interface Activatable {
  isActiveForAuthentication(): unknown;
  inactiveMessage(): unknown;
}

Manager.afterSetUser(
  async (record: Activatable | null, warden: Proxy, options: Record<string, unknown>) => {
    if (
      record != null &&
      rbObjRespondTo(record, "isActiveForAuthentication") &&
      !rtest(await record.isActiveForAuthentication())
    ) {
      const scope = options.scope as string;
      await warden.logout(scope);
      kernelThrow("warden", {
        scope,
        message: await record.inactiveMessage(),
        locale: Object.hasOwn(options, "locale") ? options.locale : I18n.locale(),
      });
    }
  },
);
