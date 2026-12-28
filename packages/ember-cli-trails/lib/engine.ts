import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import "@blazetrails/trailties/trailties/action-controller";
import type { Application } from "@blazetrails/trailties";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { EmberCli } from "./ember-cli.js";

export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);

    this.initializer("ember-cli-trails.setup", async () => {
      await import("./route-helpers.js");
    });

    this.initializer("ember-cli-trails.deprecator", (app: Application) => {
      if (rbObjRespondTo(app, "deprecators")) {
        app.deprecators.set("emberCliTrails", EmberCli.deprecator());
      }
    });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Engine, null, "EmberCli::Engine"]]);
