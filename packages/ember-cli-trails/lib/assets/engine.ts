import "../constants.engine.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import "./ember-cli-trails-assets.js";

export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);

    this.config.paths().add("app/helpers", {
      with: File.join(import.meta.dirname, "app", "helpers"),
      eagerLoad: true,
    });
  }
}
