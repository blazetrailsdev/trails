import { Logger } from "@blazetrails/ruby-compat/logger";
import { STDERR } from "@blazetrails/ruby-compat/io";
import { env } from "@blazetrails/ruby-compat/process-adapter";

/** @internal */
let _logger: Logger | null = null;

export function setLogger(logger: Logger | null): void {
  _logger = logger;
}

export function logger(): Logger {
  return (_logger ??= defaultLogger());
}

/** @internal */
function defaultLogger(): Logger {
  const debugging = env["LISTEN_GEM_DEBUGGING"] ?? "";
  let level: number;
  if (/debug|2/i.test(debugging)) {
    level = Logger.DEBUG;
  } else if (/info|true|yes|1/i.test(debugging)) {
    level = Logger.INFO;
  } else if (/warn/i.test(debugging)) {
    level = Logger.WARN;
  } else if (/fatal/i.test(debugging)) {
    level = Logger.FATAL;
  } else {
    level = Logger.ERROR;
  }

  return new Logger(STDERR, { level });
}
