import { ActionController } from "@blazetrails/actionpack";
import { Trails } from "@blazetrails/trailties";
import { NotAuthenticated, Proxy } from "@blazetrails/warden";

export class PingsController extends ActionController.API {
  async show(): Promise<void> {
    await this.render({ json: { pong: true } });
  }

  async setting(): Promise<void> {
    await this.render({ plain: String(Trails.application!.config.x.boot.setting) });
  }

  async warden(): Promise<void> {
    const warden = this.request.env["warden"];
    let notAuthenticated = false;
    if (warden instanceof Proxy) {
      try {
        await warden.session();
      } catch (e) {
        if (!(e instanceof NotAuthenticated)) throw e;
        notAuthenticated = true;
      }
    }
    await this.render({
      json: {
        proxy: warden instanceof Proxy,
        session:
          warden instanceof Proxy &&
          this.request.env["rack.session"] != null &&
          warden.rawSession() === this.request.env["rack.session"],
        authenticated: warden instanceof Proxy && (await warden.isAuthenticated()),
        notAuthenticated,
      },
    });
  }
}
