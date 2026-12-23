import "./constants.replay-logger.generated.js";
import { Logger } from "@blazetrails/ruby-compat/logger";

type Args = Parameters<Logger["add"]>;

export class ReplayLogger extends Logger {
  private _logs: Args[];

  constructor() {
    super(null);
    this._logs = [];
  }

  override add(...args: Args): boolean {
    this._logs.push(args);
    return true;
  }

  replay(logger: Pick<Logger, "add">): void {
    this._logs.forEach((args) => logger.add(...args));
    this._logs.length = 0;
  }
}
