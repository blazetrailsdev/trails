import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Manager, type Proxy as WardenProxy } from "@blazetrails/warden";
import { Proxy } from "./proxy.js";

Manager.beforeLogout(async (record: object | null, warden: WardenProxy, _options: unknown) => {
  if (rbObjRespondTo(record, "forgetMeBang")) {
    await new Proxy(warden).forgetMe(record as Parameters<Proxy["forgetMe"]>[0]);
  }
});
