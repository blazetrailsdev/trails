import { hashAset } from "@blazetrails/ruby-compat/hash";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Manager, type Proxy } from "@blazetrails/warden";

Manager.afterAuthentication(
  async (
    record: { isNeedChangePassword(): boolean },
    warden: Proxy,
    options: Record<string, unknown>,
  ) => {
    if (rbObjRespondTo(record, "isNeedChangePassword")) {
      hashAset(
        await warden.session(options.scope as string),
        "password_expired",
        record.isNeedChangePassword(),
      );
    }
  },
);
