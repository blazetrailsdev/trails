import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";

export class Configuration {
  location: string | Pathname | null = null;
  messageTemplate: string | null;
  fileUriScheme: string | null;

  constructor() {
    if (
      TopLevel.Trails != null &&
      rbObjRespondTo(TopLevel.Trails, "root") &&
      TopLevel.Trails.root() != null
    ) {
      this.location = TopLevel.Trails.root()!.join("tmp", "letter-opener");
    }
    this.messageTemplate = "default";
    this.fileUriScheme = null;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Configuration, null, "LetterOpener::Configuration"]]);
