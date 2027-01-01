import "./boot.ts";

import { Bundler } from "@blazetrails/ruby-compat/bundler";
import { constDefined, constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Trails } from "@blazetrails/trailties";

import "@blazetrails/trailties/trails";
import "@blazetrails/trailties/trailties/active-model";
import "@blazetrails/trailties/trailties/active-record";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/action-mailer";
import "@blazetrails/trailties/trailties/action-view";
import "@blazetrails/trailties/test-unit/trailtie";
import "@blazetrails/devise";
import "@blazetrails/devise-webauthn";
import "@blazetrails/devise-i18n";
import "@blazetrails/devise-invitable";
import "@blazetrails/devise-passwordless";
import "@blazetrails/devise-security";
import "@blazetrails/devise-two-factor";
import "@blazetrails/email-validator";
import "@blazetrails/letter-opener";
import "@blazetrails/omniauth";
import "@blazetrails/omniauth-rails-csrf-protection";
import "@blazetrails/trails-i18n";
import "@blazetrails/vite-trails";

import { EXAMPLE_ENCRYPTION_KEYS } from "./example-encryption-keys.ts";

await Bundler.require(...Trails.groups());

export const DeviseGallery = constDefined(TopLevel, "DeviseGallery")
  ? (constGet(TopLevel, "DeviseGallery") as object)
  : constSet(TopLevel, "DeviseGallery", {});

export class Application extends Trails.Application {
  static {
    constSet(DeviseGallery, "Application", this);
    Trails.Application.register(this, import.meta.dirname);

    this.config.loadDefaults(8.1);
    this.config.i18n.availableLocales = ["en", "es", "fr", "de", "ja"];
    this.config.i18n.fallbacks = true;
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
      "security_question_answer",
      "verification_code",
    );
    if (["development", "test", "playground"].includes(String(Trails.env))) {
      Object.assign(this.config.activeRecord.encryption, EXAMPLE_ENCRYPTION_KEYS);
    }
    this.config.generators().systemTests = null;
  }
}

declare module "@blazetrails/trailties" {
  interface ApplicationRegistry {
    application: Application;
  }
}
