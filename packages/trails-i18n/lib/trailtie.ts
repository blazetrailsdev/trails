import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { isBlank } from "@blazetrails/activesupport";
import * as I18n from "@blazetrails/i18n";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { include } from "@blazetrails/ruby-compat/include";
import type { Application } from "@blazetrails/trailties";
import { Trailtie as TrailsTrailtie } from "@blazetrails/trailties/trailtie";
import { TrailsI18n } from "./trails-i18n.js";

const __FILE__ = import.meta.filename;

declare module "@blazetrails/trailties/trailtie/configuration" {
  interface Configuration {
    trailsI18n: typeof TrailsI18n;
  }
}

export class Trailtie extends TrailsTrailtie {
  static {
    TrailsTrailtie.register(this);

    this.config.set("trailsI18n", TrailsI18n);

    this.initializer("trails-i18n", async (app: Application) => {
      const pattern = Trailtie.patternFrom(app.config.i18n.availableLocales);

      if (app.config.trailsI18n.enabledModules.size === 0) {
        TrailsI18n.enabledModules = new Set([
          "locale",
          "pluralization",
          "ordinals",
          "transliteration",
        ]);
      }

      for (const feature of TrailsI18n.enabledModules) {
        await Trailtie.add(`rails/${feature}/${pattern}${File.extname(__FILE__)}`);
      }

      Trailtie.initPluralizationModule();
    });
  }

  /** @missingRailsArgs join — PERMANENT */
  static async add(pattern: string): Promise<void> {
    const files = Dir.glob(File.join(File.dirname(__FILE__), pattern));
    I18n.loadPath().push(...files);
    await I18n.preloadTranslationFiles(files);
  }

  static patternFrom(args: string | string[] | null | undefined): string {
    const array = rbFArray(args ?? []);

    return isBlank(array)
      ? "*"
      : `{${array.map((locale) => (isSymbol(locale) ? symbolToS(locale) : locale)).join(",")}}`;
  }

  static initPluralizationModule(): void {
    include(I18n.backend().constructor, I18n.Pluralization);
  }
}
