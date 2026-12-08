import { Trailtie as BaseTrailtie, type Application } from "@blazetrails/trailties";

import { Attack } from "../attack.js";

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.initializer("rack-attack.middleware", (app: Application) => {
      app.middleware.use(Attack);
    });
  }
}
