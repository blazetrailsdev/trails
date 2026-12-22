import { Devise } from "@blazetrails/devise";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { ControllerCaptcha } from "../../../../../lib/patches/controller-captcha.js";

await rbAutoloadLoad(Devise, "SessionsController");
const DeviseSessionsController = Devise.SessionsController!;

const Captcha = ((TopLevel as Record<string, unknown>).Captcha ??= constSet(TopLevel, "Captcha", {
  name: "Captcha",
}));

export class SessionsController extends DeviseSessionsController {
  static {
    constSet(Captcha, "SessionsController", this);
    include(this, ControllerCaptcha);
  }
}
