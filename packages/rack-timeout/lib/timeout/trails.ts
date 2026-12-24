import { Runtime } from "@blazetrails/rack";
import { rbConstTableGet } from "@blazetrails/ruby-compat/classpath";
import { type Application, Trails, Trailtie as BaseTrailtie } from "@blazetrails/trailties";
import "./base.js";
import { Timeout } from "./core.js";

type MiddlewareFactory = Parameters<Application["config"]["middleware"]["insertAfter"]>[0];

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.initializer("rack-timeout.prepend", (app: Application) => {
      if (Trails.env.isTest()) return;

      const RequestId = rbConstTableGet("ActionDispatch::RequestId");
      if (RequestId !== undefined) {
        app.config.middleware.insertAfter(RequestId as MiddlewareFactory, Timeout);
      } else {
        app.config.middleware.insertBefore(Runtime, Timeout);
      }
    });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Trailtie, null, "Rack::Timeout::Trailtie"]]);
