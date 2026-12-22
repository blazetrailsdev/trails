import { Application } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/action-mailer";
import "@blazetrails/trailties/trailties/active-record";
import "@blazetrails/devise-passwordless";

export class DummyApp extends Application {
  static {
    Application.register(this, import.meta.dirname);

    this.config.loadDefaults("8.0");
  }
}
