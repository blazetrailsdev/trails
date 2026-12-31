import { I18n } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { Manager, type Proxy as WardenProxy } from "@blazetrails/warden";
import { Devise } from "../namespaces.js";
import { Proxy } from "./proxy.js";

type Resource = Parameters<Proxy["isRememberMeIsActive"]>[0];

Manager.afterSetUser(
  async (
    record: (Resource & { isTimedout(lastAccess: unknown): unknown }) | null,
    warden: WardenProxy,
    options: Record<string, unknown>,
  ) => {
    const scope = options.scope as string;
    const env = warden.request.env;

    if (
      record != null &&
      rbObjRespondTo(record, "isTimedout") &&
      (await warden.isAuthenticated(scope)) &&
      options.store !== false &&
      !rtest(env["devise.skip_timeoutable"])
    ) {
      let lastRequestAt = hashAref(await warden.session(scope), "last_request_at");

      if (Number.isInteger(lastRequestAt)) {
        lastRequestAt = Time.at(lastRequestAt).utc();
      } else if (typeof lastRequestAt === "string") {
        lastRequestAt = Time.parse(lastRequestAt);
      }

      const proxy = new Proxy(warden);

      if (
        !rtest(env["devise.skip_timeout"]) &&
        rtest(record.isTimedout(lastRequestAt)) &&
        !rtest(proxy.isRememberMeIsActive(record))
      ) {
        if (Devise.signOutAllScopes) await proxy.signOut();
        else await proxy.signOut(scope);
        kernelThrow("warden", {
          scope,
          message: ":timeout",
          locale: Object.hasOwn(options, "locale") ? options.locale : I18n.locale(),
        });
      }

      if (!rtest(env["devise.skip_trackable"])) {
        hashAset(await warden.session(scope), "last_request_at", Time.now().utc().toI());
      }
    }
  },
);
