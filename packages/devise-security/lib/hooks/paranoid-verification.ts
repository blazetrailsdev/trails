import { hashAset } from "@blazetrails/ruby-compat/hash";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Manager, type Proxy } from "@blazetrails/warden";

Manager.afterSetUser(
  async (
    record: { isNeedParanoidVerification(): boolean },
    warden: Proxy,
    options: Record<string, unknown>,
  ) => {
    if (rbObjRespondTo(record, "isNeedParanoidVerification")) {
      hashAset(
        await warden.session(options.scope as string),
        "paranoid_verify",
        record.isNeedParanoidVerification(),
      );
    }
  },
);
