import { Process } from "@blazetrails/ruby-compat/process";

export const MonotonicTime = {
  now(): number {
    return Process.clockGettime(Process.CLOCK_MONOTONIC) as number;
  },
};
