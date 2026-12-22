import { Application as TrailsApplication } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/action-mailer";
import "@blazetrails/trailties/test-unit/trailtie";
import "@blazetrails/trailties/trailties/active-record";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/controller-testing";
import "../../../lib/index.js";

export const DEVISE_ORM: string = "active_record";

export class Application extends TrailsApplication {
  static {
    TrailsApplication.register(this, import.meta.dirname);

    this.config.encoding = "utf-8";

    this.config.filterParameters.push("password");

    this.config.autoloadPaths.push(`${this.config.root}/app/${DEVISE_ORM.replaceAll("_", "-")}`);
    this.config.autoloadPaths.push(`${this.config.root}/lib`);

    this.config.secretKeyBase = "foobar";
  }
}

export const TrailsApp = { Application };
