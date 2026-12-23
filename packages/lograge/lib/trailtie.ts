import "@blazetrails/actionpack";
import "@blazetrails/actionview/log-subscriber";
import { IsolatedExecutionState } from "@blazetrails/activesupport";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Trailtie as BaseTrailtie } from "@blazetrails/trailties/trailtie";
import type { Application } from "@blazetrails/trailties";
import { Lograge } from "./lograge.js";
import { OrderedOptions } from "./ordered-options.js";

declare module "@blazetrails/trailties/trailtie/configuration" {
  interface Configuration {
    lograge: OrderedOptions;
  }
}

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.config.lograge = new OrderedOptions();
    this.config.lograge.enabled = false;

    this.initializer("deprecator", (app: Application) => {
      if (rbObjRespondTo(app, "deprecators")) app.deprecators.set("lograge", Lograge.deprecator());
    });

    this.initializer("lograge.clear_request_state", (app: Application) => {
      app.executor.toComplete(() => {
        IsolatedExecutionState.delete("lograge_location");
        IsolatedExecutionState.delete("lograge_unpermitted_params");
      });
    });

    this.config.afterInitialize(async (app: Application) => {
      if (app.config.lograge.enabled) await Lograge.setup(app);
    });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Trailtie, null, "Lograge::Trailtie"]]);
