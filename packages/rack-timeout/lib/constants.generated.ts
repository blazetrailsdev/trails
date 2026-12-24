import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./timeout/core.js";
import * as m1 from "./timeout/logger.js";
import * as m2 from "./timeout/logging-observer.js";
import * as m3 from "./timeout/support/monotonic-time.js";
import * as m4 from "./timeout/support/scheduler.js";
import * as m5 from "./timeout/support/timeout.js";

defineConstants([
  [() => m0, "Timeout", "Rack::Timeout"],
  [() => m0, "Error", "Rack::Timeout::Error"],
  [() => m0, "ExceptionWithEnv", "Rack::Timeout::ExceptionWithEnv"],
  [() => m1, "Logger", "Rack::Timeout::Logger"],
  [() => m3, "MonotonicTime", "Rack::Timeout::MonotonicTime"],
  [() => m0, "RequestDetails", "Rack::Timeout::RequestDetails"],
  [() => m0, "RequestExpiryError", "Rack::Timeout::RequestExpiryError"],
  [() => m0, "RequestTimeoutError", "Rack::Timeout::RequestTimeoutError"],
  [() => m0, "RequestTimeoutException", "Rack::Timeout::RequestTimeoutException"],
  [() => m4, "Scheduler", "Rack::Timeout::Scheduler"],
  [() => m4, "RepeatEvent", "Rack::Timeout::Scheduler::RepeatEvent"],
  [() => m4, "RunEvent", "Rack::Timeout::Scheduler::RunEvent"],
  [() => m5, "Timeout", "Rack::Timeout::Scheduler::Timeout"],
  [() => m5, "Error", "Rack::Timeout::Scheduler::Timeout::Error"],
  [() => m2, "StateChangeLoggingObserver", "Rack::Timeout::StateChangeLoggingObserver"],
]);
