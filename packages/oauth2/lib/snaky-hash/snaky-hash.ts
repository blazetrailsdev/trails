import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Extensions } from "./extensions.js";
import { Serializer } from "./serializer.js";
import { Snake } from "./snake.js";
import { StringKeyed } from "./string-keyed.js";
import { SymbolKeyed } from "./symbol-keyed.js";
import { VERSION, Version } from "./version.js";

export class Error extends StandardError {}

/** @noRailsEquivalent PERMANENT */
export class SnakyHash {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly Error: typeof Error = Error;
  static readonly Extensions: typeof Extensions = Extensions;
  static readonly Serializer: typeof Serializer = Serializer;
  static readonly Snake: typeof Snake = Snake;
  static readonly StringKeyed: typeof StringKeyed = StringKeyed;
  static readonly SymbolKeyed: typeof SymbolKeyed = SymbolKeyed;
  /** @noRailsEquivalent PERMANENT */
  static readonly Version: typeof Version = Version;
  /** @noRailsEquivalent PERMANENT */
  static readonly VERSION: string = VERSION;
}

constSet(TopLevel, "SnakyHash", SnakyHash);

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    SnakyHash?: typeof SnakyHash;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Error, null, "SnakyHash::Error"]]);
