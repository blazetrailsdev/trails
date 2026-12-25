import { Application as TrailsApplication } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/action-mailer";
import "@blazetrails/letter-opener/letter-opener-web";

export class Application extends TrailsApplication {
  static {
    TrailsApplication.register(this, import.meta.dirname);

    this.config.eagerLoad = false;
    this.config.secretKeyBase = "secret_key_base";
    this.config.actionDispatch.showExceptions = "none";
    this.config.actionController.allowForgeryProtection = false;
    this.config.actionMailer.deliveryMethod = "test";
    this.config.actionMailer.letterOpenerSettings = { messageTemplate: "light" };
  }
}

export const Dummy = { Application };
