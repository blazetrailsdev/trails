import { constSet } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { SessionsController as DeviseSessionsController } from "@blazetrails/devise/app/controllers/devise/sessions-controller";

const Admins = ((TopLevel as Record<string, unknown>).Admins ??= constSet(TopLevel, "Admins", {
  name: "Admins",
}));

export class SessionsController extends DeviseSessionsController {
  static {
    constSet(Admins, "SessionsController", this);
  }

  override async new(block?: Parameters<DeviseSessionsController["new"]>[0]): Promise<void> {
    (await this.flash).set("special", `Welcome to ${rbInspect(this.controllerPath())} controller!`);
    await super.new(block);
  }
}
