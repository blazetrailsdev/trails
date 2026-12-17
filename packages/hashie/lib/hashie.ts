import { classModule, extend } from "@blazetrails/ruby-compat/include";
import { Array as HashieArray } from "./array.js";
import { PrettyInspect as ArrayPrettyInspect } from "./extensions/array/pretty-inspect.js";
import { KeyConflictWarning as KeyConflictWarningModule } from "./extensions/key-conflict-warning.js";
import { PrettyInspect as HashPrettyInspect } from "./extensions/pretty-inspect.js";
import {
  StringifyKeys as StringifyKeysModule,
  type ClassMethods,
} from "./extensions/stringify-keys.js";
import { Hash as HashieHash } from "./hash.js";
import { Hashie } from "./logger.js";
import "./mash.js";
import { Utils as HashieUtils } from "./utils.js";
import { VERSION as HASHIE_VERSION } from "./version.js";

export class Extensions {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  static readonly KeyConflictWarning: typeof KeyConflictWarningModule = KeyConflictWarningModule;
  static readonly StringifyKeys = StringifyKeysModule;
  static readonly PrettyInspect: typeof HashPrettyInspect = HashPrettyInspect;
  static readonly Array: { readonly PrettyInspect: typeof ArrayPrettyInspect } = {
    PrettyInspect: ArrayPrettyInspect,
  };
}

declare module "./logger.js" {
  namespace Hashie {
    let VERSION: typeof HASHIE_VERSION;
    let Array: typeof HashieArray;
    let Hash: typeof HashieHash;
    let Utils: typeof HashieUtils;
    let Extensions: typeof import("./hashie.js").Extensions;
    let stringifyKeysRecursivelyBang: (typeof ClassMethods)["stringifyKeysRecursivelyBang"];
    let stringifyKeysBang: (typeof ClassMethods)["stringifyKeysBang"];
    let stringifyKeys: (typeof ClassMethods)["stringifyKeys"];
  }
}

Hashie.VERSION = HASHIE_VERSION;
Hashie.Hash = HashieHash;
Hashie.Array = HashieArray;
Hashie.Utils = HashieUtils;
Hashie.Extensions = Extensions;

extend(Hashie, StringifyKeysModule.ClassMethods);

export type { ToHashOptions } from "./hash.js";
export { Hashie };

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Extensions, null, "Hashie::Extensions"],
  [() => Extensions, "Array", "Hashie::Extensions::Array"],
]);
