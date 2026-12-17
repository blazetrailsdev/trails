import { flatten, uniqBang } from "@blazetrails/ruby-compat/array";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { Hashie } from "../logger.js";

export class KeyConflictWarning {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  static CannotDisableMashWarnings = class CannotDisableMashWarnings extends StandardError {
    constructor() {
      super(
        "you cannot disable warnings on the base Mash class; " +
          "please subclass the Mash and disable it in the subclass",
      );
    }
  };

  /** @internal */
  private _disableWarnings?: boolean;
  /** @internal */
  private _disabledWarnings?: string[];

  /** @missingRailsArgs uniq! — PERMANENT */
  disableWarnings(...methodKeys: (string | string[])[]): void {
    if ((this as unknown) === Hashie.Mash) throw new KeyConflictWarning.CannotDisableMashWarnings();

    const disabledWarnings = this.disabledWarnings();
    if (methodKeys.some((methodKey) => rtest(methodKey))) {
      disabledWarnings.push(...(flatten(methodKeys) as string[]));
      uniqBang(disabledWarnings);
    } else {
      disabledWarnings.length = 0;
    }

    this._disableWarnings = true;
  }

  isDisableWarnings(methodKey: string | null = null): boolean {
    if (this.disabledWarnings().length > 0 && methodKey != null) {
      return this.disabledWarnings().includes(
        isSymbol(methodKey) ? symbolToS(methodKey) : methodKey,
      );
    }

    if (!Object.hasOwn(this, "_disableWarnings")) {
      const superclass = Object.getPrototypeOf(this) as Partial<KeyConflictWarning>;
      this._disableWarnings = superclass.isDisableWarnings?.() ?? false;
    }
    return this._disableWarnings!;
  }

  disabledWarnings(): string[] {
    if (!Object.hasOwn(this, "_disabledWarnings")) {
      const superclass = Object.getPrototypeOf(this) as Partial<KeyConflictWarning>;
      this._disabledWarnings = [...(superclass.disabledWarnings?.() ?? [])];
    }
    return this._disabledWarnings!;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => KeyConflictWarning, null, "Hashie::Extensions::KeyConflictWarning"],
  [
    () => KeyConflictWarning,
    "CannotDisableMashWarnings",
    "Hashie::Extensions::KeyConflictWarning::CannotDisableMashWarnings",
  ],
]);
