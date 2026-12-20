import { OmniAuth } from "@blazetrails/omniauth";
import { Trailtie as BaseTrailtie } from "@blazetrails/trailties/trailtie";
import { TokenVerifier } from "./token-verifier.js";

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.initializer("omniauth-rails_csrf_protection.initialize", () => {
      OmniAuth.config().setRequestValidationPhase(new TokenVerifier());
    });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Trailtie, null, "OmniAuth::TrailsCsrfProtection::Trailtie"]]);
