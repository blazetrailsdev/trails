import { OmniAuth } from "@blazetrails/omniauth";
import { Trailtie } from "@blazetrails/trailties/trailtie";
import { TokenVerifier } from "./token-verifier.js";

export class Railtie extends Trailtie {
  static {
    Trailtie.register(this);

    this.initializer("omniauth-rails_csrf_protection.initialize", () => {
      OmniAuth.config().setRequestValidationPhase(new TokenVerifier());
    });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Railtie, null, "OmniAuth::TrailsCsrfProtection::Trailtie"]]);
