import { ActionController } from "@blazetrails/actionpack";
import type { Proxy } from "@blazetrails/warden";

export class DashboardController extends ActionController.API {
  static {
    this.beforeAction(":authenticateBang");
  }

  async show(): Promise<void> {
    const warden = this.request.env["warden"] as Proxy;
    await this.render({ json: { user: await warden.user() } });
  }

  protected async authenticateBang(): Promise<void> {
    await (this.request.env["warden"] as Proxy).authenticateBang();
  }
}
