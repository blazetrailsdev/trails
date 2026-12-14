import { Trailtie as BaseTrailtie } from "@blazetrails/trailties/trailtie";
import { Testing } from "./testing.js";

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.initializer("trails_controller_testing", () => {
      Testing.install();
    });
  }
}

Object.assign(Testing, { Trailtie });

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Trailtie, null, "Trails::Controller::Testing::Trailtie"]]);
