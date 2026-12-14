import { Application as TrailsApplication } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/action-controller";
import "../../../lib/index.js";

export class Application extends TrailsApplication {
  static {
    TrailsApplication.register(this, import.meta.dirname);
  }
}

export const Dummy = { Application };
