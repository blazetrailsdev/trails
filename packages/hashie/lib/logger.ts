import { classModule } from "@blazetrails/ruby-compat/include";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { stdout as $stdout } from "@blazetrails/ruby-compat/process-adapter";

export class Hashie {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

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
