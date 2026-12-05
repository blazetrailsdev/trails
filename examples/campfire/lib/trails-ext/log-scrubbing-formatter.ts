import { Formatter } from "@blazetrails/ruby-compat/logger/formatter";

export class LogScrubbingFormatter extends Formatter {
  static readonly BOT_KEY_IN_PATH = /(\/rooms\/\d+\/)\d+-[A-Za-z0-9]+/g;

  override call(severity: string, time: Date, progname: unknown, message: unknown): string {
    return this.scrub(super.call(severity, time, progname, message));
  }

  private scrub(line: string): string {
    return line.replace(LogScrubbingFormatter.BOT_KEY_IN_PATH, "$1[FILTERED]");
  }
}
