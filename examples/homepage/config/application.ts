import { Application } from "@blazetrails/trailties";
import "@blazetrails/trailties/trails";
import "@blazetrails/trailties/trailties/active-record";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/action-view";
import "@blazetrails/trailties/trailties/action-mailer";
import "@blazetrails/trailties/trailties/active-job";
import "@blazetrails/activestorage/engine";
import "@blazetrails/actiontext/engine";
import "@blazetrails/turbo/engine";

export class Homepage extends Application {
  static {
    Application.register(this, import.meta.dirname);
    this.config.loadDefaults("8.0");
    this.config.secretKeyBase = "x".repeat(128);
    this.config.activeStorage.service = "local";
    this.config.activeStorage.drawRoutes = false;
    this.config.turbo.drawRoutes = false;
  }
}

declare module "@blazetrails/trailties" {
  interface ApplicationRegistry {
    application: Homepage;
  }
}
