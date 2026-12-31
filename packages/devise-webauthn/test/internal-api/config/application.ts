import { Application } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/action-mailer";
import "@blazetrails/trailties/trailties/active-record";
import "@blazetrails/devise-webauthn";

export class InternalApi extends Application {
  static {
    Application.register(this, import.meta.dirname);

    this.config.loadDefaults("8.1");
    this.config.secretKeyBase = "2b8d6f0c3e".repeat(8);
    this.config.apiOnly = true;
    this.config.cacheStore = ":memory_store";
    this.config
      .paths()
      .get("app/models")!
      .push(`${import.meta.dirname}/../../internal/app/models`);
  }
}
