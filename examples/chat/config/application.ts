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
import "@blazetrails/solid-queue/engine";
import "@blazetrails/lexxy/lexxy/engine";
import "@blazetrails/autolink";
import "@blazetrails/vite-trails";
import type { Pool } from "../lib/web-push/pool.ts";

await Bundler.require(...Trails.groups());

export const Chat = constSet(TopLevel, "Chat", {});

export class Application extends Trails.Application {
  static {
    constSet(Chat, "Application", this);
    Trails.Application.register(this, import.meta.dirname);

    this.config.loadDefaults("8.0");

    this.config.autoloadLib({ ignore: ["assets", "tasks", "trails-ext"] });

    // Configure parameters to be partially matched (e.g. passw matches password) and filtered from the log file
    // and from the output of inspecting a record. Use this to limit dissemination of sensitive information.
    // See the ActiveSupport::ParameterFilter documentation for supported notations and behaviors.
    this.config.filterParameters.push(
      "passw",
      "email",
      "secret",
      "token",
      "_key",
      "crypt",
      "salt",
      "certificate",
      "otp",
      "ssn",
      "cvv",
      "cvc",
      "endpoint",
      "message.body",
    );

    this.config.i18n.fallbacks = true;
  }
}

declare module "@blazetrails/trailties" {
  interface ApplicationRegistry {
    application: Application;
  }
  interface ConfigurationRegistry {
    appVersion: string;
    gitRevision: string | undefined;
  }
  interface CustomRegistry {
    vapid: { publicKey: string | null; privateKey: string | null };
    webPushPool: Pool;
  }
}

declare module "@blazetrails/activesupport" {
  interface EnvironmentInquirer {
    isPlayground(): boolean;
  }
}
