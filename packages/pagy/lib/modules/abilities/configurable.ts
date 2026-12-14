import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { toF } from "@blazetrails/ruby-compat/numeric";
import { rbInspect, TopLevel, rbObjAsString, toS } from "@blazetrails/ruby-compat/object";
import type {} from "@blazetrails/i18n";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";

import { InternalError } from "../../classes/exceptions.js";
import type { Pagy } from "../../pagy.js";

type PagyClass = typeof Pagy;

export const Configurable = {
  /** @missingRailsName destination — PERMANENT */
  sync(
    this: PagyClass,
    resource: string,
    destination: string | Pathname,
    ...targets: string[]
  ): void {
    const files = Dir.glob(toS(this.ROOT.join(`${resource}s`, `{${targets.join(",")}}`)));
    const basenames = files.map((f) => File.basename(f));
    const unknownn = targets.filter((t) => !basenames.includes(t));
    if (unknownn.length > 0) {
      throw new InternalError(`Resource not known: ${unknownn.join(", ")}`);
    }

    FileUtils.cp(files, rbObjAsString(destination));
  },

  /** @missingRailsArgs read — PERMANENT */
  devTools(this: PagyClass, { wandScale = 1 }: { wandScale?: unknown } = {}): string {
    return (
      `<script id="pagy-ai-widget">\n` +
      `  ${File.read(toS(this.ROOT.join("javascripts/ai_widget.js")))}\n` +
      `</script>\n` +
      `<script id="pagy-wand" data-scale="${rbInspect(toF(wandScale))}">\n` +
      `  ${File.read(toS(this.ROOT.join("javascripts/wand.js")))}\n` +
      `</script>\n` +
      `<style id="pagy-wand-default">\n` +
      `  ${File.read(toS(this.ROOT.join("stylesheets/pagy.css")))}\n` +
      `</style>\n`
    );
  },

  async translateWithTheSlowerI18nGemBang(this: PagyClass): Promise<void> {
    const I18n = TopLevel.I18n!;
    (this as { I18n: unknown }).I18n = I18n;
    await I18n.setLoadPath([...I18n.loadPath(), ...Dir.glob(toS(this.ROOT.join("locales/*.yml")))]);
  },
};
