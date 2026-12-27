import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Application as TrailsApplication } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/ember-cli-trails";
import "@blazetrails/ember-cli-trails/assets";

export class Application extends TrailsApplication {
  static readonly CACHE_CONTROL_FIVE_MINUTES = "public, max-age=300";

  static {
    TrailsApplication.register(this, import.meta.dirname);

    this.config.eagerLoad = false;
    this.config.considerAllRequestsLocal = true;
    this.config.actionController.performCaching = false;
    this.config.actionDispatch.showExceptions = "none";
    this.config.publicFileServer.enabled = true;
    this.config.publicFileServer.headers = {
      "cache-control": Application.CACHE_CONTROL_FIVE_MINUTES,
    };
    this.config.secretKeyBase = "SECRET_KEY_BASE";
  }
}

export const Dummy = constSet(TopLevel, "Dummy", { Application });
