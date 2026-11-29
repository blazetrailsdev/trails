import { delegate } from "@blazetrails/activesupport";
import type { Base } from "@blazetrails/useragent/browsers/base";
import { UserAgent } from "@blazetrails/useragent/user-agent";
import type { Version } from "@blazetrails/useragent/version";

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- Ruby `delegate` (`platform_agent.rb:8`); the class/interface merge is how the mixin surfaces on the type side. */
export interface PlatformAgent {
  browser(): string | null;
  version(): Version | null;
  product(): unknown;
  os(): string | null;
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the interface above. */
export class PlatformAgent {
  /** @internal */
  private userAgentString: string | null = null;
  private _userAgent?: Base;

  constructor(userAgentString: string | null) {
    this.userAgentString = userAgentString;
  }

  isDesktop(): boolean {
    return !this.isMobile();
  }

  isMobile(): boolean {
    return this.isPhone() || this.isTablet() || this.isMobileApp();
  }

  isPhone(): boolean {
    return this.isIphone() || this.isAndroid() || this.isOtherPhones();
  }

  isIphone(): boolean {
    return this.isMatch(/iPhone/);
  }

  isAndroidPhone(): boolean {
    return !this.isAndroidApp() && this.isAndroid();
  }

  isOtherPhones(): boolean {
    return this.isMatch(/(iPod|Windows Phone|BlackBerry|BB10.*Mobile|Mobile.*Firefox)/);
  }

  isTablet(): boolean {
    return this.isIpad() || this.isMatch(/(Kindle|Silk)/);
  }

  isIpad(): boolean {
    return this.isMatch(/iPad/);
  }

  isAndroid(): boolean {
    return this.isMatch(/Android/);
  }

  isNativeApp(): boolean {
    return this.isMobileApp() || this.isDesktopApp();
  }

  isMobileApp(): boolean {
    return this.isIosApp() || this.isAndroidApp();
  }

  isIphoneApp(): boolean {
    return this.isIphone() && this.isIosApp();
  }

  isIpadApp(): boolean {
    return this.isIpad() && this.isIosApp();
  }

  isIosApp(): boolean {
    return false;
  }

  isAndroidApp(): boolean {
    return false;
  }

  isDesktopApp(): boolean {
    return this.isMacApp() || this.isWindowsApp();
  }

  isMacApp(): boolean {
    return false;
  }

  isWindowsApp(): boolean {
    return false;
  }

  isMissing(): boolean {
    return this.userAgentString == null;
  }

  appVersion(): Version | null {
    return this.isNativeApp() ? this.userAgent().at(-1)!.version : null;
  }

  toString(): string {
    switch (true) {
      case this.isIpadApp():
        return "iPad app";
      case this.isIphoneApp():
        return "iPhone app";
      case this.isAndroidApp():
        return "Android app";
      case this.isMacApp():
        return "Mac app";
      case this.isWindowsApp():
        return "Windows app";
      case this.isTablet():
        return "tablet";
      case this.isPhone():
        return "phone";
      case this.isMissing():
        return "missing";
      default:
        return "web";
    }
  }

  /** @internal */
  protected isMatch(pattern: RegExp): boolean {
    return pattern.test(this.userAgentString ?? "");
  }

  /** @internal */
  protected userAgent(): Base {
    return (this._userAgent ??= UserAgent.parse(this.userAgentString));
  }
}

delegate.call(PlatformAgent.prototype, "browser", "version", "product", "os", { to: "userAgent" });
