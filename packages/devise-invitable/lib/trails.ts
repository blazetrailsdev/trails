import { TopLevel, onLoad } from "@blazetrails/activesupport";
import "@blazetrails/devise";
import { Helpers as MailersHelpers } from "@blazetrails/devise/mailers/helpers";
import { Mapping as DeviseMapping } from "@blazetrails/devise/mapping";
import { ParameterSanitizer as DeviseParameterSanitizer } from "@blazetrails/devise/parameter-sanitizer";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined, include, prepend } from "@blazetrails/ruby-compat/include";
import { rbFRequire } from "@blazetrails/ruby-compat/load";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { Application } from "@blazetrails/trailties";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { Helpers } from "./controllers/helpers.js";
import { Mailer } from "./mailer.js";
import { Mapping } from "./mapping.js";
import { DeviseInvitable } from "./namespaces.js";
import { ParameterSanitizer } from "./parameter-sanitizer.js";

export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);

    /** @inventedArm add — PERMANENT */
    this.config.paths().add("config/locales", {
      with: File.join(import.meta.dirname, "config", "locales"),
      glob: `**/*${File.extname(import.meta.filename)}`,
    });

    this.initializer("devise_invitable.deprecator", (app: Application) => {
      if (rbObjRespondTo(app, "deprecators")) {
        app.deprecators.set("devise_invitable", DeviseInvitable.deprecator());
      }
    });

    onLoad("action_controller", function (this: object) {
      include(this, Helpers);
    });

    this.initializer("devise_invitable.mailer", () => {
      include(MailersHelpers, Mailer);
    });

    /**
     * @inventedArm rbFRequire — PERMANENT
     * @inventedArm if — PERMANENT
     */
    this.initializer(
      "devise_invitable.records",
      { after: "load_config_initializers" },
      async () => {
        await rbFRequire(DeviseInvitable.loadPath, "devise_invitable/invitation");
        if (constDefined(TopLevel, "ActiveJob")) {
          await rbFRequire(DeviseInvitable.loadPath, "devise_invitable/invitation_delivery_job");
        }
      },
    );

    this.config.afterInitialize(() => {
      prepend(DeviseMapping, Mapping);
      prepend(DeviseParameterSanitizer, ParameterSanitizer);
    });
  }
}

DeviseInvitable.Engine = Engine;
