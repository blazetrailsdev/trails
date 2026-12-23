import { SimpleDelegator } from "@blazetrails/ruby-compat/delegate";

export class SilentLogger extends SimpleDelegator {
  debug(..._args: unknown[]): void {}

  info(..._args: unknown[]): void {}

  warn(..._args: unknown[]): void {}

  error(..._args: unknown[]): void {}

  fatal(..._args: unknown[]): void {}

  unknown(..._args: unknown[]): void {}
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SilentLogger, null, "Lograge::SilentLogger"]]);
