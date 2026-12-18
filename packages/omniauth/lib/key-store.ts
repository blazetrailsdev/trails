import { Mash } from "@blazetrails/hashie/mash";

export class KeyStore extends Mash {
  static overrideLogging(): void {
    this.disableWarnings();
  }

  static {
    this.overrideLogging();
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => KeyStore, null, "OmniAuth::KeyStore"]]);
