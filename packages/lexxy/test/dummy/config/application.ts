import { Application } from "@blazetrails/trailties";
import "@blazetrails/trailties/all";
import "@blazetrails/turbo/engine";
import "@blazetrails/activestorage/transformers/image-processing-transformer.js";
import "../../../lib/lexxy/engine.js";

export class Dummy extends Application {
  static {
    Application.register(this, import.meta.dirname);

    this.config.loadDefaults("8.0");

    this.config.actionController.includeAllHelpers = false;

    this.config.hosts = [];
  }
}
