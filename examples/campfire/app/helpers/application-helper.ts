import {
  htmlSafe,
  isBlank,
  isPresent,
  presence,
  type SafeBuffer,
} from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";
import { capitalize } from "@blazetrails/ruby-compat";
import { safeJoin } from "@blazetrails/actionview";
import { Current } from "../models/current.ts";
import { isAllEmoji } from "../../lib/trails-ext/string.ts";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";

type Host = ViewHost & {
  pageTitle?: string | null;
  bodyClass?: string | null;
  request: { referrer: string | null; url: string };
  rootPath(): string;
};

export const ApplicationHelper = {
  /** @noRailsEquivalent PERMANENT — `String#all_emoji?` (lib/rails_ext/string.rb), a core extension a template reaches through its helpers, by operator ruling (2026-11-29). */
  isAllEmoji,

  /** @noRailsEquivalent PERMANENT — `Object#present?`, a core extension a template reaches through its helpers, by operator ruling (2026-11-29). */
  isPresent,

  /** @noRailsEquivalent PERMANENT — `Object#presence`, a core extension a template reaches through its helpers, by operator ruling (2026-11-29). */
  presence,

  /** @noRailsEquivalent PERMANENT — `String#capitalize`, a core extension a template reaches through its helpers, by operator ruling (2026-11-29). */
  capitalize,

  pageTitleTag(this: Host): SafeBuffer {
    return this.tag().title(this.pageTitle ?? "Campfire");
  },

  /**
   * Campfire reports server errors to Sentry (config/initializers/sentry.ts); these tags hand
   * the browser SDK the same DSN and release, in production with telemetry on.
   *
   * @noRailsEquivalent PERMANENT
   */
  sentryMetaTags(this: Host): SafeBuffer | null {
    const dsn = process.env.SENTRY_DSN;
    if (!(Trails.env.isProduction() && isBlank(process.env.SKIP_TELEMETRY) && isPresent(dsn))) {
      return null;
    }
    return safeJoin([
      (this.tag as unknown as (n: string, o: object) => SafeBuffer)("meta", {
        name: "sentry-dsn",
        content: dsn,
      }),
      (this.tag as unknown as (n: string, o: object) => SafeBuffer)("meta", {
        name: "sentry-release",
        content: process.env.GIT_REVISION ?? "",
      }),
    ]);
  },

  currentUserMetaTags(this: Host): SafeBuffer | null {
    if (Current.user != null) {
      return safeJoin([
        (this.tag as unknown as (n: string, o: object) => SafeBuffer)("meta", {
          name: "current-user-id",
          content: Current.user.id,
        }),
        (this.tag as unknown as (n: string, o: object) => SafeBuffer)("meta", {
          name: "current-user-name",
          content: Current.user.name,
        }),
      ]);
    }
    return null;
  },

  customStylesTag(this: Host): SafeBuffer | null {
    const customStyles = Current._account?.custom_styles;
    if (customStyles) {
      return this.tag().style(htmlSafe(String(customStyles)), { data: { turboTrack: "reload" } });
    }
    return null;
  },

  async bodyClasses(this: Host): Promise<string> {
    return [
      this.bodyClass,
      ApplicationHelper.adminBodyClass.call(this),
      await ApplicationHelper.accountLogoBodyClass.call(this),
    ]
      .filter((x) => x != null)
      .join(" ");
  },

  linkBack(this: Host): SafeBuffer {
    let backUrl = this.request.referrer;
    if (backUrl == null || backUrl === this.request.url) backUrl = this.rootPath();
    return ApplicationHelper.linkBackTo.call(this, backUrl);
  },

  linkBackTo(this: Host, destination: string): SafeBuffer {
    return this.linkTo(destination, { class: "btn" }, null, () =>
      this.imageTag("arrow-left.svg", { aria: { hidden: "true" }, size: 20 }).plus(
        this.tag().span("Go Back", { class: "for-screen-reader" }),
      ),
    );
  },

  /** @internal */
  adminBodyClass(): string | null {
    return Current.user?.isCanAdminister() ? "admin" : null;
  },

  /** @internal */
  async accountLogoBodyClass(): Promise<string | null> {
    const logo = (await Current.account())?.logo;
    if (logo != null) await logo.load();
    return logo?.isAttached() ? "account-has-logo" : null;
  },
};

declare module "@blazetrails/actionview" {
  interface Base {
    pageTitle?: string | null;
    bodyClass?: string | null;
  }
}
