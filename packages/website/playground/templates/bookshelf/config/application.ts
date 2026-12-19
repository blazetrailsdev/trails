import { Application } from "@blazetrails/trailties";
import "@blazetrails/trailties/trails";
import "@blazetrails/trailties/trailties/active-record";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/action-view";

export class BookshelfApp extends Application {
  static {
    Application.register(this, import.meta.dirname);
    this.config.loadDefaults("8.0");
    this.config.eagerLoad = false;
    this.config.considerAllRequestsLocal = true;
    if ("location" in globalThis) this.config.hosts.push(location.hostname);
  }
}

declare module "@blazetrails/trailties" {
  interface ApplicationRegistry {
    application: BookshelfApp;
  }
}
