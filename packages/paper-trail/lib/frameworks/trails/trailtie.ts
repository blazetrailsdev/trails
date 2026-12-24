import "../../constants.trailtie.generated.js";
import "@blazetrails/actionpack";
import { IsolatedExecutionState, onLoad } from "@blazetrails/activesupport";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { include } from "@blazetrails/ruby-compat/include";
import { Trails, type Application } from "@blazetrails/trailties";
import { Trailtie as TrailsTrailtie } from "@blazetrails/trailties/trailtie";
import { PaperTrail } from "../../paper-trail.js";
import "../active-record.js";
import { Controller } from "./controller.js";

export class Trailtie extends TrailsTrailtie {
  static {
    TrailsTrailtie.register(this);

    /** @inventedArm toComplete — PERMANENT */
    this.initializer("paper_trail", { before: "load_config_initializers" }, (app: Application) => {
      onLoad("action_controller", function (this: object) {
        include(this, Controller);
      });

      onLoad("active_record", function (this: object) {
        include(this, PaperTrail.Model);
      });

      if (new Gem.Version(Trails.RAILS_VERSION.STRING).compare(new Gem.Version("7.1"))! >= 0) {
        app.deprecators.set("paper_trail", PaperTrail.deprecator());
      }

      app.executor.toComplete(() => IsolatedExecutionState.delete("paper_trail"));
    });
  }
}
