import "./constants.engine.generated.js";
import type { Application } from "@blazetrails/trailties";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Kaminari } from "./kaminari.js";
import "./trailtie.js";

export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);

    this.initializer("deprecator", (app: Application) => {
      if (rbObjRespondTo(app, "deprecators"))
        app.deprecators.set("kaminari", Kaminari.deprecator());
    });
  }
}
