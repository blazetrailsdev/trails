import { ActionController } from "@blazetrails/actionpack";

export class InertiaApiTestController extends ActionController.API {
  async index(): Promise<void> {
    await this.render({ json: { ok: true } });
  }

  async externalRedirect(): Promise<void> {
    await this.redirectTo("http://external-website.com/some_path", { allowOtherHost: true });
  }
}
