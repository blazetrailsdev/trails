import { describe, expect, it } from "vitest";
import { PlatformAgent } from "../lib/platform-agent.js";

class BasecampAgent extends PlatformAgent {
  override isIosApp(): boolean {
    return this.isMatch(/BC3 iOS/);
  }

  override isAndroidApp(): boolean {
    return this.isMatch(/BC3 Android/);
  }

  override isMacApp(): boolean {
    return this.isMatch(/Electron/) && this.isMatch(/basecamp3/) && this.isMatch(/Macintosh/);
  }

  override isWindowsApp(): boolean {
    return this.isMatch(/Electron/) && this.isMatch(/basecamp3/) && this.isMatch(/Windows/);
  }
}

describe("PlatformAgentTest", () => {
  const WINDOWS_PHONE =
    "Mozilla/5.0 (Mobile; Windows Phone 8.1; Android 4.0; ARM; Trident/7.0; Touch; rv:11.0; IEMobile/11.0; NOKIA; Lumia 520) like iPhone OS 7_0_3 Mac OS X AppleWebKit/537 (KHTML, like Gecko) Mobile Safari/537";
  const CHROME_DESKTOP =
    "Mozilla/5.0 (Windows NT 6.1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/41.0.2228.0 Safari/537.36";
  const CHROME_ANDROID =
    "Mozilla/5.0 (Linux; Android 4.4; Nexus 5 Build/_BuildID_) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/30.0.0.0 Mobile Safari/537.36";
  const SAFARI_IPHONE =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 8_1 like Mac OS X) AppleWebKit/600.1.4 (KHTML, like Gecko) Version/8.0 Mobile/12B410 Safari/600.1.4";
  const SAFARI_IPAD =
    "Mozilla/5.0 (iPad; CPU iPhone OS 8_1 like Mac OS X) AppleWebKit/600.1.4 (KHTML, like Gecko) Version/8.0 Mobile/12B410 Safari/600.1.4";
  const BASECAMP_MAC =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_3) AppleWebKit/537.36 (KHTML, like Gecko) basecamp3/1.0.2 Chrome/47.0.2526.110 Electron/0.36.7 Safari/537.36";
  const BASECAMP_WINDOWS =
    "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) basecamp3/1.0.2 Chrome/49.0.2623.75 Electron/0.36.7 Safari/537.36";
  const BASECAMP_IPAD = "BC3 iOS/3.0.1 (build 13; iPad Air 2); iOS 9.3";
  const BASECAMP_IPHONE = "BC3 iOS/3.0.1 (build 13; iPhone 6S); iOS 9.3";
  const BASECAMP_ANDROID = "BC3 Android/3.0.1 (build 13; Galaxy S3); Marshmallow";

  it("chrome is via web", () => {
    expect(platform(CHROME_DESKTOP)).toBe("web");
  });

  it("safari iOS is via phone", () => {
    expect(platform(SAFARI_IPHONE)).toBe("phone");
  });

  it("safari iPad is via tablet", () => {
    expect(platform(SAFARI_IPAD)).toBe("tablet");
  });

  it("basecamp iPhone is via iPhone app", () => {
    expect(platform(BASECAMP_IPHONE)).toBe("iPhone app");
  });

  it("basecamp iPad is via iPad app", () => {
    expect(platform(BASECAMP_IPAD)).toBe("iPad app");
  });

  it("basecamp Android is via Android app", () => {
    expect(platform(BASECAMP_ANDROID)).toBe("Android app");
  });

  it("basecamp Mac is via Mac app", () => {
    expect(platform(BASECAMP_MAC)).toBe("Mac app");
  });

  it("basecamp Windows is via Windows app", () => {
    expect(platform(BASECAMP_WINDOWS)).toBe("Windows app");
  });

  it("blank user agent is via missing", () => {
    expect(platform(null)).toBe("missing");
  });

  it("other phones are via phone", () => {
    expect(platform(WINDOWS_PHONE)).toBe("phone");
  });

  it("non-native app android detection", () => {
    expect(isAndroidPhone(CHROME_ANDROID), "CHROME_ANDROID should be android phone").toBeTruthy();

    expect(isAndroidPhone(SAFARI_IPHONE), "SAFARI_IPHONE should not be android phone").toBeFalsy();
    expect(isAndroidPhone(BASECAMP_ANDROID), "BC3_ANDROID should not be android phone").toBeFalsy();
  });

  function platform(agent: string | null): string {
    return new BasecampAgent(agent).toString();
  }

  function isAndroidPhone(agent: string): boolean {
    return new BasecampAgent(agent).isAndroidPhone();
  }
});
