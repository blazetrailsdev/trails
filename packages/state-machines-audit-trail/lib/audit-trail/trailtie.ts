import { Trailtie as TrailsTrailtie } from "@blazetrails/trailties/trailtie";

export class Trailtie extends TrailsTrailtie {
  static {
    TrailsTrailtie.register(this);

    this.generators(async () => {
      await import("../audit-trail-generator.js");
    });
  }
}
