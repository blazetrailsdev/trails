import { Concern, extend } from "@blazetrails/activesupport";
import { withLocale } from "@blazetrails/i18n";
import { block as rbBlock } from "@blazetrails/ruby-compat/hash";

interface TranslationJob {
  locale: string | null;
}

interface TranslationClass {
  aroundPerform(...filters: unknown[]): void;
}

/** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips */
export const Translation = {};
extend(Translation, Concern);

Concern.included.call(Translation, null, function (this: TranslationClass) {
  this.aroundPerform(
    rbBlock(function (job: TranslationJob, block: () => unknown) {
      return withLocale(job.locale, block);
    }),
  );
});

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Translation, null, "ActiveJob::Translation"]]);
