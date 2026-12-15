import type { AnyClass } from "./descendants-tracker.js";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Interlock } from "./dependencies/interlock.js";
import { deprecator } from "./deprecator.js";

export class Dependencies {
  static interlock: Interlock = new Interlock();

  static runInterlock<T>(block: () => T | Promise<T>): Promise<T> {
    return this.interlock.running(block);
  }

  static loadInterlock<T>(block?: () => T): T | undefined {
    deprecator().warn(
      "ActiveSupport::Dependencies.load_interlock is deprecated and " +
        "will be removed in Rails 9.0. The loading interlock is no longer " +
        "used since Rails switched to Zeitwerk for autoloading.",
    );
    if (block) return block();
  }

  static unloadInterlock<T>(block: () => T | Promise<T>): Promise<T | undefined> {
    return this.interlock.unloading(block);
  }

  static autoloadPaths: string[] = [];

  static autoloadOncePaths: (string | Pathname)[] = [];

  static _eagerLoadPaths: Set<string | Pathname> = new Set();

  static _autoloadedTrackedClasses: Set<AnyClass> = new Set();

  static autoloader: { reload(): Promise<void>; eagerLoad(): Promise<void> } | null = null;

  /** @inventedArm eagerLoad — PERMANENT */
  static async clear(): Promise<void> {
    await this.unloadInterlock(async () => {
      this._autoloadedTrackedClasses.clear();
      await this.autoloader!.reload();
      await this.autoloader!.eagerLoad();
    });
  }

  static isEagerLoad(path: string | Pathname): boolean {
    return this._eagerLoadPaths.has(path);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Dependencies, null, "ActiveSupport::Dependencies"]]);
