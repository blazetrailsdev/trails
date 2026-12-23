import { Logger } from "@blazetrails/activesupport";
import type { StringIO } from "@blazetrails/ruby-compat/string-io";

export function messageLogger(logOutput: StringIO): Logger {
  const logger = new Logger(logOutput);
  logger.formatter = (_severity: unknown, _time: unknown, _progname: unknown, msg: unknown) => msg;
  return logger;
}
