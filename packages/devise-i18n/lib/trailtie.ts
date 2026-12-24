import { isBlank, kernelArray, onLoad } from "@blazetrails/activesupport";
import * as I18n from "@blazetrails/i18n";
import { aryJoin } from "@blazetrails/ruby-compat/array";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { Application } from "@blazetrails/trailties";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { Trailtie as TrailsTrailtie } from "@blazetrails/trailties/trailtie";
import { DeviseI18n } from "./namespaces.js";
import { ViewHelpers } from "./view-helpers.js";

const __FILE__ = import.meta.filename;

export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);

    this.isolateNamespace(DeviseI18n);

    this.initializer("devise_i18n.action_controller", () => {
      onLoad("action_controller", function (this: { helper(...args: object[]): void }) {
        if (rbObjRespondTo(this, "helper")) this.helper(ViewHelpers);
      });
    });
  }
}

export class Trailtie extends TrailsTrailtie {
  static {
    TrailsTrailtie.register(this);

    this.initializer("devise-i18n", (app: Application) => {
      const pattern = Trailtie.patternFrom(app.config.i18n.availableLocales);

      Trailtie.add(`rails/locales/${pattern}${File.extname(__FILE__)}`);
    });
  }

  /** @missingRailsArgs join — PERMANENT */
  static add(pattern: string): void {
    const files = Dir.glob(File.join(File.dirname(__FILE__), ".", pattern));
    I18n.loadPath().push(...files);
  }

  static patternFrom(args: string | string[] | null | undefined): string {
    const array = kernelArray(args ?? []);
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- a locale may be a Symbol, which joins as its name
    return isBlank(array) ? "*" : `{${aryJoin(array, ",")}}`;
  }
}

Object.assign(DeviseI18n, { Engine, Trailtie });
