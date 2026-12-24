import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Trailtie } from "./trailtie.js";

export class TrailsI18n {
  declare static Trailtie: typeof Trailtie;

  private static _enabledModules?: Set<string>;

  static get enabledModules(): Set<string> {
    return (this._enabledModules ??= new Set());
  }

  static set enabledModules(other: Iterable<string>) {
    this._enabledModules = new Set(other);
  }
}

TopLevel.TrailsI18n = TrailsI18n;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    TrailsI18n?: typeof TrailsI18n;
  }
}
