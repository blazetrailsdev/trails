import { Reloader, TopLevel, onLoad } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined, include } from "@blazetrails/ruby-compat/include";
import { rbFRequire } from "@blazetrails/ruby-compat/load";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { Helpers } from "./controllers/helpers.js";
import { DeviseSecurity } from "./namespaces.js";
import { Patches } from "./patches.js";

export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);

    /** @inventedArm add — PERMANENT */
    this.config.paths().add("config/locales", {
      with: File.join(import.meta.dirname, "config", "locales"),
      glob: `**/*${File.extname(import.meta.filename)}`,
    });

    onLoad("action_controller", function (this: object) {
      include(this, Helpers);
    });

    Reloader.toPrepare(async () => {
      if (constDefined(TopLevel, "ApplicationRecord")) {
        await rbFRequire(
          DeviseSecurity.loadPath,
          "devise-security/models/active_record/old_password",
        );
      }
      Patches.apply();
    });
  }
}

DeviseSecurity.Engine = Engine;
