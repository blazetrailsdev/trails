import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { Manager, type Proxy } from "@blazetrails/warden";

Manager.afterSetUser(
  { except: "fetch" },
  async (
    record: { updateTrackedFieldsBang(request: unknown): Promise<unknown> } | null,
    warden: Proxy,
    options: Record<string, unknown>,
  ) => {
    if (
      rbObjRespondTo(record, "updateTrackedFieldsBang") &&
      (await warden.isAuthenticated(options.scope)) &&
      !rtest(warden.request().env["devise.skip_trackable"])
    ) {
      await record!.updateTrackedFieldsBang(warden.request());
    }
  },
);
