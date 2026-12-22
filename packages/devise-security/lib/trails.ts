import { Reloader, TopLevel, onLoad } from "@blazetrails/activesupport";
import { Callbacks } from "@blazetrails/actionpack/action-dispatch";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined, include } from "@blazetrails/ruby-compat/include";
import { rbFRequire } from "@blazetrails/ruby-compat/load";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { Trails } from "@blazetrails/trailties";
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

    if (Trails.RAILS_VERSION.STRING > "5") {
      /** @inventedArm if — PERMANENT */
      Reloader.toPrepare(async () => {
        await rbAutoloadLoad(Object, "ApplicationRecord");
        if (constDefined(TopLevel, "ApplicationRecord")) {
          await rbFRequire(
            DeviseSecurity.loadPath,
            "devise-security/models/active_record/old_password",
          );
        }
        await Patches.apply();
      });
    } else {
      (Callbacks as unknown as Pick<typeof Reloader, "toPrepare">).toPrepare(async () => {
        await Patches.apply();
      });
    }
  }
}

DeviseSecurity.Engine = Engine;
