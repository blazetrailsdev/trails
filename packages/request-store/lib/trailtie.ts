import { constSet } from "@blazetrails/ruby-compat/include";
import { RequestId } from "@blazetrails/actionpack";
import { Reloader } from "@blazetrails/activesupport";
import { Trailtie as BaseTrailtie } from "@blazetrails/trailties/trailtie";
import type { Application } from "@blazetrails/trailties";
import { Middleware } from "./middleware.js";
import { RequestStore } from "./request-store.js";

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.initializer("request_store.insert_middleware", (app: Application) => {
      app.config.middleware.insertAfter(RequestId, Middleware);

      Reloader.toComplete(() => {
        RequestStore.clearBang();
      });
    });
  }
}
constSet(RequestStore, "Trailtie", Trailtie);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Trailtie, null, "RequestStore::Trailtie"]]);
