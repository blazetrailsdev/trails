import { Application } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/action-mailer";
import "@blazetrails/trailties/trailties/active-record";
import "@blazetrails/devise-webauthn";

export class Internal extends Application {
  static {
    Application.register(this, import.meta.dirname);

    this.config.loadDefaults("8.1");
    this.config.secretKeyBase = "7c2f9a4e1b".repeat(8);
  }
}
