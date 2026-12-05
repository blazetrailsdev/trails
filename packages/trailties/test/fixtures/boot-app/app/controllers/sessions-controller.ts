import { ActionController } from "@blazetrails/actionpack";
import type { Proxy } from "@blazetrails/warden";

export class SessionsController extends ActionController.API {
  async new(): Promise<void> {
    const options = this.request.env["warden.options"] as Record<string, unknown> | undefined;
    await this.render({
      json: {
        attemptedPath: options?.attemptedPath ?? null,
        pathInfo: this.request.env["PATH_INFO"],
      },
      status: 401,
    });
  }

  async create(): Promise<void> {
    await (this.request.env["warden"] as Proxy).authenticateBang();
    await this.head(":created");
  }
}
