import { Attack } from "../attack.js";
import { Trailtie as BaseTrailtie } from "@blazetrails/trailties/trailtie";

import type { Application } from "@blazetrails/trailties";

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.initializer("rack-attack.middleware", (app: Application) => {
      app.middleware.use(Attack);
    });
  }
}
