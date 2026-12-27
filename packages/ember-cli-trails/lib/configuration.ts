import { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import { include } from "@blazetrails/ruby-compat/include";
import { Singleton } from "@blazetrails/ruby-compat/singleton";
import { App, type AppOptions } from "./app.js";

export class Configuration {
  declare static instance: () => Configuration;

  static {
    include(this, Singleton);
  }

  watcher: string | null = null;
  private _apps: HashWithIndifferentAccess<App> | null = null;

  app(name: string, options: AppOptions = {}): App {
    const app = new App(name, options);
    this.apps().store(name, app);
    return app;
  }

  apps(): HashWithIndifferentAccess<App> {
    return (this._apps ??= new HashWithIndifferentAccess<App>());
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Configuration, null, "EmberCli::Configuration"]]);
