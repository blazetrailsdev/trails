import { Tryable } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { File } from "@blazetrails/ruby-compat/file";
import { Devise } from "../namespaces.js";
import "./routing.js";

export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.url);
    this.calledFrom(File.dirname(this.calledFrom()!));

    this.initializer("devise_passwordless.routing", () => {
      Devise.addModule("magicLinkAuthenticatable", {
        model: true,
        strategy: true,
        route: { magicLink: [null, "show"], session: [null, "new", "destroy"] },
        controller: "sessions",
      });
    });

    this.initializer("devise_passwordless.log_filter_check", () => {
      const params =
        (Tryable.try(
          Tryable.try(Tryable.try(Trails, "application"), "config"),
          "filterParameters",
        ) as unknown[] | null) ?? [];

      Devise.Passwordless.checkFilterParameters(params);
    });
  }
}

Devise.Passwordless.Engine = Engine;
