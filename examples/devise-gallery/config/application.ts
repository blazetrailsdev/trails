import "./boot.ts";

import { Bundler } from "@blazetrails/ruby-compat/bundler";
import { constDefined, constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Trails } from "@blazetrails/trailties";
import type {} from "@blazetrails/letter-opener";

import "@blazetrails/trailties/trails";
import "@blazetrails/trailties/trailties/active-model";
import "@blazetrails/trailties/trailties/active-record";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/action-mailer";
import "@blazetrails/trailties/trailties/action-view";
import "@blazetrails/trailties/test-unit/trailtie";

await Bundler.require(...Trails.groups());

export const DeviseGallery = constDefined(TopLevel, "DeviseGallery")
  ? (constGet(TopLevel, "DeviseGallery") as object)
  : constSet(TopLevel, "DeviseGallery", {});

export class Application extends Trails.Application {
  static {
    constSet(DeviseGallery, "Application", this);
    Trails.Application.register(this, import.meta.dirname);

    this.config.loadDefaults(8.1);
    this.config.autoloadLib({ ignore: ["assets", "tasks"] });

    this.config.filterParameters.push(
      "passw",
      "email",
      "secret",
      "token",
      "_key",
      "crypt",
      "salt",
      "certificate",
      "otp",
      "ssn",
      "cvv",
      "cvc",
    );
    this.config.generators().systemTests = null;
  }
}

declare module "@blazetrails/trailties" {
  interface ApplicationRegistry {
    application: Application;
  }
}
