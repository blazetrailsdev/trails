import * as Sentry from "@sentry/node";
import { isBlank } from "@blazetrails/activesupport";
import type { ErrorSubscriber } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";

/**
 * sentry-rails' `Sentry::Rails::ErrorSubscriber`, which sentry-rails registers on
 * `Rails.error`; trails has no sentry-rails port, so Campfire registers it over Sentry's
 * Node SDK.
 *
 * @noRailsEquivalent PERMANENT
 */
export const SentryErrorSubscriber: ErrorSubscriber = {
  report(error, { handled, severity, context, source }) {
    Sentry.captureException(error, {
      level: severity,
      tags: { handled: String(handled), source },
      contexts: { "rails.error": context },
    });
  },
};

if (Trails.env.isProduction() && isBlank(process.env.SKIP_TELEMETRY)) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    dataCollection: { userInfo: false, cookies: false },
    release: process.env.GIT_REVISION,
  });
  Trails.error.subscribe(SentryErrorSubscriber);
}
