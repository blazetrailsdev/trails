import { extend } from "@blazetrails/ruby-compat/include";
import { Array } from "./array.js";
import { PrettyInspect as ArrayPrettyInspect } from "./extensions/array/pretty-inspect.js";
import { PrettyInspect } from "./extensions/pretty-inspect.js";
import { StringifyKeys } from "./extensions/stringify-keys.js";
import { Hash } from "./hash.js";
import { Hashie } from "./logger.js";
import { Utils } from "./utils.js";
import { VERSION } from "./version.js";

Hashie.VERSION = VERSION;
Hashie.Hash = Hash;
Hashie.Array = Array;
Hashie.Utils = Utils;
Hashie.Extensions = {
  StringifyKeys,
  PrettyInspect,
  Array: { PrettyInspect: ArrayPrettyInspect },
};

extend(Hashie, StringifyKeys.ClassMethods);

export type { ToHashOptions } from "./hash.js";
export { Hashie } from "./logger.js";
