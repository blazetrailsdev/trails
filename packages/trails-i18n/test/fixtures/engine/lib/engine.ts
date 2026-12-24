import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";

export class LocaleEngine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);
  }
}
