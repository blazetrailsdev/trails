import { constSet } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { Devise } from "@blazetrails/devise";

await rbAutoloadLoad(Devise, "SessionsController");
const DeviseSessionsController = Devise.SessionsController!;
type DeviseSessionsController = InstanceType<typeof DeviseSessionsController>;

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
