import { HTTP_STATUS_CODES } from "@blazetrails/rack";
import {
  BacktraceCleaner,
  classAttribute,
  LogSubscriber as BaseLogSubscriber,
  NotificationEvent as Event,
  TopLevel,
} from "@blazetrails/activesupport";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { ActionDispatch } from "../namespaces.js";

export class LogSubscriber extends BaseLogSubscriber {
  declare static backtraceCleaner: BacktraceCleaner;

  static {
    classAttribute.call(this, "backtraceCleaner", { default: new BacktraceCleaner() });
  }

  redirect(event: Event): void {
    const payload = event.payload;

    this.info(undefined, () => `Redirected to ${rbObjAsString(payload.location)}`);

    if (ActionDispatch.verboseRedirectLogs) {
      this.info(undefined, () => `↳ ${rbObjAsString(payload.sourceLocation)}`);
    }

    this.info(undefined, () => {
      const status = payload.status as number;

      let message = `Completed ${rbObjAsString(status)} ${rbObjAsString(HTTP_STATUS_CODES[status])} in ${Math.round(event.duration)}ms`;
      if (TopLevel.Trails?.env !== undefined && TopLevel.Trails.env.isDevelopment())
        message += "\n\n";

      return message;
    });
  }
}

LogSubscriber.subscribeLogLevel("redirect", "info");
