import { DEVISE_ORM, Test } from "./boot.js";

import { Application as TrailsApplication } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/action-mailer";
import "@blazetrails/trailties/test-unit/trailtie";
import "@blazetrails/trailties/trailties/active-record";
import "@blazetrails/controller-testing";

import { Devise } from "@blazetrails/devise";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";

export class Application extends TrailsApplication {
  static {
    TrailsApplication.register(this, import.meta.dirname);

    this.config.autoloadPaths = this.config.autoloadPaths.filter((p) => {
      const kind = /\/app\/(\w+)$/.exec(p)?.[1];
      return !(kind != null && !["controllers", "helpers", "mailers", "views"].includes(kind));
    });
    this.config.autoloadPaths.push(`${this.config.root}/app/${DEVISE_ORM.replaceAll("_", "-")}`);

    this.config.filterParameters.push("password");

    this.config.actionMailer.defaultUrlOptions = { host: "localhost", port: 3000 };

    this.config.toPrepare(async () => {
      await rbAutoloadLoad(Devise, "SessionsController");
      Devise.SessionsController!.layout("application");
    });

    if (DEVISE_ORM === "active_record") {
      if (Test.isRails70()) {
        this.config.activeRecord.legacyConnectionHandling = false;
      }
    }

    if (Test.isRails70AndUp()) {
      this.config.activeSupport.cacheFormatVersion = 7.0;
    }
  }
}

export const TrailsApp = { Application };
