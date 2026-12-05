import { Enumerator, toEnum } from "@blazetrails/ruby-compat/enumerator";
import type { Deprecation, DeprecationBehaviorInput } from "../deprecation.js";

type OptionName = "silenced" | "debug" | "behavior" | "disallowedBehavior" | "disallowedWarnings";

export class Deprecators {
  private _options: Map<OptionName, unknown>;
  private _deprecators: Map<string, Deprecation>;

  constructor() {
    this._options = new Map();
    this._deprecators = new Map();
  }

  get(name: string): Deprecation | undefined {
    return this._deprecators.get(name);
  }

  set(name: string, deprecator: Deprecation): void {
    this.applyOptions(deprecator);
    this._deprecators.set(name, deprecator);
  }

  /** @missingRailsCall each_value — PERMANENT */
  each(): Enumerator<Deprecation>;
  each(block: (deprecator: Deprecation) => void): void;
  each(block?: (deprecator: Deprecation) => void): Enumerator<Deprecation> | void {
    if (!block) return toEnum<Deprecation>(this, "each");
    for (const deprecator of this._deprecators.values()) block(deprecator);
  }

  setSilenced(silenced: boolean): void {
    this.setOption("silenced", silenced);
  }

  setDebug(debug: boolean): void {
    this.setOption("debug", debug);
  }

  setBehavior(behavior: DeprecationBehaviorInput): void {
    this.setOption("behavior", behavior);
  }

  setDisallowedBehavior(disallowedBehavior: DeprecationBehaviorInput): void {
    this.setOption("disallowedBehavior", disallowedBehavior);
  }

  setDisallowedWarnings(disallowedWarnings: Deprecation["disallowedWarnings"]): void {
    this.setOption("disallowedWarnings", disallowedWarnings);
  }

  silence<T>(block: () => T): T {
    this.each((deprecator) => deprecator.beginSilence());
    const endSilence = () => this.each((deprecator) => deprecator.endSilence());
    let result: T;
    try {
      result = block();
    } catch (error) {
      endSilence();
      throw error;
    }
    if (result != null && typeof (result as unknown as PromiseLike<unknown>).then === "function") {
      return Promise.resolve(result as unknown).finally(endSilence) as T;
    }
    endSilence();
    return result;
  }

  private setOption(name: OptionName, value: unknown): void {
    this._options.set(name, value);
    this.each((deprecator) => {
      (deprecator as unknown as Record<string, unknown>)[name] = value;
    });
  }

  private applyOptions(deprecator: Deprecation): void {
    for (const [name, value] of this._options) {
      (deprecator as unknown as Record<string, unknown>)[name] = value;
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Deprecators, null, "ActiveSupport::Deprecation::Deprecators"]]);
