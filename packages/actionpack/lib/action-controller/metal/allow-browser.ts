import { ActionController } from "../../namespaces.js";
import { UserAgent } from "@blazetrails/useragent";
import type { Base as UserAgentBase } from "@blazetrails/useragent/browsers/base.js";
import { Version } from "@blazetrails/useragent/version.js";
import {
  Concern,
  Notifications,
  isPresent,
  TopLevel,
  extend,
  type Included,
} from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { rbFSend } from "@blazetrails/ruby-compat/object";

import type { Request } from "../../action-dispatch/http/request.js";
import type { CallbackOptions, beforeAction } from "../../abstract-controller/callbacks.js";

export type BrowserVersions = "modern" | Record<string, string | false>;

type Block = ((this: any) => unknown) | string;

/** @internal */
export interface AllowBrowserClassHost {
  beforeAction: OmitThisParameter<typeof beforeAction>;
}

interface AllowBrowserHost {
  request: Request;
  render(options: Record<string, unknown>): unknown;
}

export const ClassMethods = {
  allowBrowser(
    this: AllowBrowserClassHost,
    {
      versions,
      block = function (this: AllowBrowserHost) {
        return this.render({
          file: File.join(TopLevel.Trails!.root()!, "public/406-unsupported-browser.html"),
          layout: false,
          status: ":not_acceptable",
        });
      },
      ...options
    }: { versions: BrowserVersions; block?: Block } & CallbackOptions,
  ): void {
    this.beforeAction(
      (controller) =>
        (controller as unknown as Included<typeof AllowBrowser>).allowBrowser({
          versions: versions,
          block: block,
        }),
      options,
    );
  },
};

export const AllowBrowser = { ClassMethods, allowBrowser };
extend(AllowBrowser, Concern);

/**
 * @missingRailsCall require — PERMANENT
 * @internal
 */
export async function allowBrowser(
  this: AllowBrowserHost,
  { versions, block }: { versions: BrowserVersions; block: Block },
): Promise<void> {
  if (new BrowserBlocker(this.request, { versions: versions }).blocked) {
    await Notifications.instrument(
      "browser_block.action_controller",
      { request: this.request, versions: versions },
      () => (typeof block === "string" ? rbFSend(this, block) : block.call(this)),
    );
  }
}

const SETS: Record<string, Record<string, string | false>> = {
  modern: { safari: "17.2", chrome: "120", firefox: "121", opera: "106", ie: false },
};

export class BrowserBlocker {
  private _request: Request;
  private _versions: BrowserVersions;
  private _parsed?: UserAgentBase;
  private _expanded?: Record<string, string | false>;

  constructor(request: Request, { versions }: { versions: BrowserVersions }) {
    this._request = request;
    this._versions = versions;
  }

  get request(): Request {
    return this._request;
  }

  get versions(): Record<string, string | false> {
    return { ...this.expandedVersions() };
  }

  get blocked(): boolean {
    return this.isUserAgentVersionReported() && this.isUnsupportedBrowser();
  }

  /** @internal */
  parsedUserAgent(): UserAgentBase {
    this._parsed ??= UserAgent.parse(this.request.userAgent);
    return this._parsed;
  }

  /** @internal */
  isUserAgentVersionReported(): boolean {
    return (
      isPresent(this.request.userAgent) && isPresent(String(this.parsedUserAgent().version() ?? ""))
    );
  }

  /** @internal */
  isUnsupportedBrowser(): boolean {
    return this.isVersionGuardedBrowser() && this.isVersionBelowMinimumRequired() && !this.isBot();
  }

  /** @internal */
  isVersionGuardedBrowser(): boolean {
    return this.minimumBrowserVersionForBrowser() !== undefined;
  }

  /** @internal */
  isBot(): boolean {
    return this.parsedUserAgent().isBot();
  }

  /** @internal */
  isVersionBelowMinimumRequired(): boolean {
    if (
      this.minimumBrowserVersionForBrowser() != null &&
      this.minimumBrowserVersionForBrowser() !== false
    ) {
      return this.parsedUserAgent()
        .version()!
        .lessThan(new Version(String(this.minimumBrowserVersionForBrowser())));
    } else {
      return true;
    }
  }

  /** @internal */
  minimumBrowserVersionForBrowser(): string | false | undefined {
    return this.expandedVersions()[this.normalizedBrowserName()];
  }

  /** @internal */
  expandedVersions(): Record<string, string | false> {
    if (!this._expanded) {
      const v = this._versions;
      this._expanded = typeof v === "string" ? (SETS[v] ?? {}) : v;
    }
    return this._expanded;
  }

  /** @internal */
  normalizedBrowserName(): string {
    const name = this.parsedUserAgent().browser()!.toLowerCase();
    switch (name) {
      case "internet explorer":
        return "ie";
      default:
        return name;
    }
  }
}

ActionController.AllowBrowser = AllowBrowser;
