import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { Time } from "@blazetrails/date";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { Admin } from "../trails-app/app/active-record/admin.js";
import { User } from "../trails-app/app/active-record/user.js";

type Options = Record<string, unknown>;

interface Host {
  request: { env: Record<string, unknown> };
  _user?: User;
  _admin?: Admin;
}

declare module "@blazetrails/actionpack/testing" {
  interface IntegrationTest {
    warden(): unknown;
    createUser(options?: Options): Promise<User>;
    createAdmin(options?: Options): Promise<Admin>;
  }
}

rbModDefineMethod(IntegrationTest, "warden", function (this: Host) {
  return this.request.env["warden"];
});

rbModDefineMethod(
  IntegrationTest,
  "createUser",
  async function (this: Host, options: Options = {}) {
    return (this._user ??= await (async () => {
      const user = await User.createBang({
        username: "usertest",
        email: options.email ?? "user@test.com",
        password: options.password ?? "12345678",
        passwordConfirmation: options.password ?? "12345678",
        created_at: Time.now().utc(),
      });
      if (options.confirmation_sent_at != null && options.confirmation_sent_at !== false) {
        await user.updateAttribute("confirmation_sent_at", options.confirmation_sent_at);
      }
      if (options.confirm !== false) await user.confirm();
      if (options.locked === true) await user.lockAccessBang();
      User.validationsPerformed = false;
      return user;
    })());
  },
);

rbModDefineMethod(
  IntegrationTest,
  "createAdmin",
  async function (this: Host, options: Options = {}) {
    return (this._admin ??= await (async () => {
      const admin = await Admin.createBang({
        email: options.email ?? "admin@test.com",
        password: "123456",
        passwordConfirmation: "123456",
        active: options.active,
      });
      if (options.confirm !== false) await admin.confirm();
      return admin;
    })());
  },
);
