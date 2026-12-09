import { Bundler, constSet, TopLevel } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";

import "@blazetrails/trailties/trailties/active-record";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/action-view";
import "@blazetrails/trailties/test-unit/trailtie";
import "@blazetrails/actioncable/engine";
import "@blazetrails/trailties/trailties/active-job";
import "@blazetrails/turbo/engine";
import "@blazetrails/stimulus/engine";
import "@blazetrails/activestorage/engine";
import "@blazetrails/actiontext/engine";
import "@blazetrails/solid-cable/engine";
import "@blazetrails/solid-cache/engine";
import "@blazetrails/solid-queue/engine";
import "@blazetrails/geared-pagination/engine";
import "@blazetrails/lexxy/lexxy/engine";
import "@blazetrails/jbuilder/railtie";
import "@blazetrails/vite-trails";

await Bundler.require(...Trails.groups());

export const Campfire = constSet(TopLevel, "Campfire", {});

export class Application extends Trails.Application {
  static {
    constSet(Campfire, "Application", this);
    Trails.Application.register(this, import.meta.dirname);

    this.config.loadDefaults("8.0");

    this.config.autoloadLib({ ignore: ["assets", "tasks", "trails-ext"] });

    this.config.i18n.fallbacks = true;
  }
}

declare module "@blazetrails/trailties" {
  interface ApplicationRegistry {
    application: Application;
  }
}
