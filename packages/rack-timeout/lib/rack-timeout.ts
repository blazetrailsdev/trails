import "./timeout/base.js";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export {
  Error,
  ExceptionWithEnv,
  RequestDetails,
  RequestExpiryError,
  RequestTimeoutError,
  RequestTimeoutException,
  Timeout,
} from "./timeout/core.js";
export { Logger } from "./timeout/logger.js";
export { StateChangeLoggingObserver } from "./timeout/logging-observer.js";
export { MonotonicTime } from "./timeout/support/monotonic-time.js";
export { RepeatEvent, RunEvent, Scheduler } from "./timeout/support/scheduler.js";
import "./constants.generated.js";

const { Trails } = TopLevel as { Trails?: { RAILS_VERSION?: { MAJOR: number } } };
if (Trails?.RAILS_VERSION != null && Trails.RAILS_VERSION.MAJOR >= 3) {
  await import("./timeout/trails.js");
}
