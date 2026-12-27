import { randomBytes } from "node:crypto";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Application as TrailsApplication } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/active-model";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/inertia";

export const Dummy: { Application?: typeof TrailsApplication } = constSet(TopLevel, "Dummy", {});

export class Application extends TrailsApplication {
  static {
    constSet(Dummy, "Application", this);
    TrailsApplication.register(this, import.meta.dirname);

    this.config.loadDefaults("8.1");

    this.config.secretKeyBase = randomBytes(16).toString("hex");
  }
}
