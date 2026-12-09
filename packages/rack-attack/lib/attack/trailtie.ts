import { Trailtie as BaseTrailtie, type Application } from "@blazetrails/trailties";

import { Attack } from "../attack.js";

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.initializer(
      "rack-attack.require_store_clients",
      { before: "load_environment_config" },
      async () => {
        for (const load of Object.values(Attack.loadPath)) {
          await load().catch((error: { code?: string }) => {
            if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
            return null;
          });
        }
      },
    );

    this.initializer("rack-attack.middleware", (app: Application) => {
      app.middleware.use(Attack);
    });
  }
}
