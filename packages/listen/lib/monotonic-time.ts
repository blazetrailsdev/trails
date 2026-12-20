import { Process } from "@blazetrails/ruby-compat/process";

let now: () => number;

if ("CLOCK_MONOTONIC" in Process) {
  now = function now(): number {
    return Process.clockGettime(Process.CLOCK_MONOTONIC);
  };
} else if ("CLOCK_MONOTONIC_RAW" in Process) {
  now = function now(): number {
    return Process.clockGettime((Process as { CLOCK_MONOTONIC_RAW?: string }).CLOCK_MONOTONIC_RAW!);
  };
} else {
  now = function now(): number {
    return Date.now() / 1000;
  };
}

export const MonotonicTime = { now };
