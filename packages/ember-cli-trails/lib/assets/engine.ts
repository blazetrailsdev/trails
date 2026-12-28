import "../constants.engine.generated.js";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import "./ember-cli-trails-assets.js";

export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);

    this.config.setRoot(import.meta.dirname);
  }
}
