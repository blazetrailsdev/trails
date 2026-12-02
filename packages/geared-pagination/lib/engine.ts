import { ActionController } from "@blazetrails/actionpack";
import { include, onLoad } from "@blazetrails/activesupport";
import type { Application } from "@blazetrails/trailties";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { Controller } from "./controller.js";
import { GearedPagination } from "./geared-pagination.js";

export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);

    this.initializer("geared_pagination", () => {
      onLoad("action_controller", () => {
        include(ActionController.Base, Controller);
      });
    });

    if (GearedPagination.isTrails71()) {
      this.initializer("geared_pagination.deprecator", (app: Application) => {
        app.deprecators.set("gearedPagination", GearedPagination.deprecator());
      });
    }
  }
}
