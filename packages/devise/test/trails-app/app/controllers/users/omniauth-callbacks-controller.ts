import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { Devise } from "@blazetrails/devise";
import { User } from "../../active-record/user.js";

await rbAutoloadLoad(Devise, "OmniauthCallbacksController");
const DeviseOmniauthCallbacksController = Devise.OmniauthCallbacksController!;

const Users = ((TopLevel as Record<string, unknown>).Users ??= constSet(TopLevel, "Users", {
  name: "Users",
}));

export class OmniauthCallbacksController extends DeviseOmniauthCallbacksController {
  static {
    constSet(Users, "OmniauthCallbacksController", this);
  }

  async facebook(): Promise<void> {
    const data = (
      rbObjRespondTo(this.request, "getHeader")
        ? this.request.getHeader("omniauth.auth")
        : this.request.env["omniauth.auth"]
    ) as Record<string, Record<string, unknown>>;
    await this.session.set("devise.facebook_data", data["extra"]["user_hash"]);
    await this.render({ json: data });
  }

  async signInFacebook(): Promise<void> {
    const user = (await User.toAdapter().findFirst({ email: "user@test.com" }))!;
    user.rememberMe = true;
    await this.signIn(user);
    await this.render({ body: "" });
  }
}
