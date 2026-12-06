import { PlatformAgent } from "@blazetrails/platform-agent";

export class ApplicationPlatform extends PlatformAgent {
  isIos(): boolean {
    return this.isMatch(/iPhone|iPad/);
  }

  override isAndroid(): boolean {
    return this.isMatch(/Android/);
  }

  isMac(): boolean {
    return this.isMatch(/Macintosh/);
  }

  isChrome(): boolean {
    return /Chrome/.test(this.userAgent().browser() ?? "");
  }

  isFirefox(): boolean {
    return /Firefox|FxiOS/.test(this.userAgent().browser() ?? "");
  }

  isSafari(): boolean {
    return /Safari/.test(this.userAgent().browser() ?? "");
  }

  isEdge(): boolean {
    return /Edg/.test(this.userAgent().browser() ?? "");
  }

  isAppleMessages(): boolean {
    return this.isMatch(/facebookexternalhit/i) && this.isMatch(/Twitterbot/i);
  }

  override isMobile(): boolean {
    return this.isIos() || this.isAndroid();
  }

  override isDesktop(): boolean {
    return !this.isMobile();
  }

  isWindows(): boolean {
    return this.operatingSystem() === "Windows";
  }

  operatingSystem(): string | null {
    const platform = this.userAgent().platform() ?? "";
    if (/Android/.test(platform)) return "Android";
    if (/iPad/.test(platform)) return "iPad";
    if (/iPhone/.test(platform)) return "iPhone";
    if (/Macintosh/.test(platform)) return "macOS";
    if (/Windows/.test(platform)) return "Windows";
    if (/CrOS/.test(platform)) return "ChromeOS";
    const os = this.os();
    return os != null && /Linux/.test(os) ? "Linux" : os;
  }
}
