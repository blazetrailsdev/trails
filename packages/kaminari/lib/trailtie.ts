import "./constants.trailtie.generated.js";
import { Trailtie as TrailsTrailtie } from "@blazetrails/trailties/trailtie";

export class Trailtie extends TrailsTrailtie {
  static {
    TrailsTrailtie.register(this);

    this.initializer("kaminari", () => {});
  }
}
