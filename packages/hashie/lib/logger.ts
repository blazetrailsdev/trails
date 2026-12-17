import { Logger } from "@blazetrails/ruby-compat/logger";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { stdout as $stdout } from "@blazetrails/ruby-compat/process-adapter";
import type { ClassMethods } from "./extensions/stringify-keys.js";

export class Hashie {
  /** @noRailsEquivalent PERMANENT */
  declare static VERSION: string;
  declare static Array: typeof import("./array.js").Array;
  declare static Hash: typeof import("./hash.js").Hash;
  declare static Utils: typeof import("./utils.js").Utils;
  /** @noRailsEquivalent PERMANENT */
  declare static Extensions: {
    StringifyKeys: typeof import("./extensions/stringify-keys.js").StringifyKeys;
    PrettyInspect: typeof import("./extensions/pretty-inspect.js").PrettyInspect;
    Array: { PrettyInspect: typeof import("./extensions/array/pretty-inspect.js").PrettyInspect };
  };
  declare static stringifyKeysBang: (typeof ClassMethods)["stringifyKeysBang"];
  declare static stringifyKeys: (typeof ClassMethods)["stringifyKeys"];

  /** @internal */
  private static _logger: Logger | null = null;

  static get logger(): Logger {
    return (this._logger ??= new Logger($stdout));
  }

  static set logger(logger: Logger) {
    this._logger = logger;
  }
}

TopLevel.Hashie = Hashie;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Hashie?: typeof Hashie;
  }
}
