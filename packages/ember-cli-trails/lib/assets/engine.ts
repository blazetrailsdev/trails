import "../constants.engine.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import "./ember-cli-trails-assets.js";

export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);
  }

  static override findRoot(from: string | undefined): Pathname {
    return new Pathname(File.realpath(from!));
  }
}
