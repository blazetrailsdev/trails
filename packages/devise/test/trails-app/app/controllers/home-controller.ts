import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationController } from "./application-controller.js";

export class HomeController extends ApplicationController {
  static {
    constSet(TopLevel, "HomeController", this);
  }

  index(): void {}

  private(): void {}

  userDashboard(): void {}

  adminDashboard(): void {}

  join(): void {}

  async set(): Promise<void> {
    await this.session.set("devise.foo_bar", "something");
    await this.head(":ok");
  }

  async unauthenticated(): Promise<void> {
    await this.render({ body: "unauthenticated", status: ":unauthorized" });
  }
}
