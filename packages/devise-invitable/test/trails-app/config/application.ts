import { DEVISE_ORM } from "./boot.js";

import { Application as TrailsApplication } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/action-mailer";
import "@blazetrails/trailties/test-unit/trailtie";
import "@blazetrails/trailties/trailties/active-record";
import "@blazetrails/controller-testing";
import { Base } from "@blazetrails/activerecord";

export const PARENT_MODEL_CLASS = (DEVISE_ORM === "active_record" ? Base : Object) as typeof Base;

import "@blazetrails/devise";
import "@blazetrails/devise-invitable";

export class Application extends TrailsApplication {
  static {
    TrailsApplication.register(this, import.meta.dirname);

    this.config.filterParameters.push("password");
    this.config.actionMailer.defaultUrlOptions = { host: "localhost:3000" };
  }
}

export const TrailsApp = { Application };
