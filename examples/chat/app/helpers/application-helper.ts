import { htmlSafe, isPresent, presence, type SafeBuffer } from "@blazetrails/activesupport";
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
  /** @noRailsEquivalent CONVERGEABLE example-apps-override-compute-asset-path-for-propshaft */
  computeAssetPath(source: string): string {
    return `/assets/${source}`;
  },

  /** @noRailsEquivalent PERMANENT — `String#all_emoji?` (lib/rails_ext/string.rb), a core extension a template reaches through its helpers, by operator ruling (2026-11-29). */
  isAllEmoji,

  /** @noRailsEquivalent PERMANENT — `Object#present?`, a core extension a template reaches through its helpers, by operator ruling (2026-11-29). */
  isPresent,

  /** @noRailsEquivalent PERMANENT — `Object#presence`, a core extension a template reaches through its helpers, by operator ruling (2026-11-29). */
  presence,

  /** @noRailsEquivalent PERMANENT — `String#capitalize`, a core extension a template reaches through its helpers, by operator ruling (2026-11-29). */
  capitalize,

  pageTitleTag(this: Host): SafeBuffer {
    return this.tag().title(this.pageTitle ?? "Chat");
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

  async customStylesTag(this: Host): Promise<SafeBuffer | null> {
    const customStyles = (await Current.account())?.custom_styles;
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
