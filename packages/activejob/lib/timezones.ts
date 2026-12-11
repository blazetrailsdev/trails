import { Concern, extend, useZone } from "@blazetrails/activesupport";
import { block as rbBlock } from "@blazetrails/ruby-compat/hash";

interface TimezonesJob {
  timezone: string | null;
}

interface TimezonesClass {
  aroundPerform(...filters: unknown[]): void;
}

/** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips */
export const Timezones = {};
extend(Timezones, Concern);

Concern.included.call(Timezones, null, function (this: TimezonesClass) {
  this.aroundPerform(
    rbBlock(function (job: TimezonesJob, block: () => unknown) {
      return useZone(job.timezone, block);
    }),
  );
});

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Timezones, null, "ActiveJob::Timezones"]]);
