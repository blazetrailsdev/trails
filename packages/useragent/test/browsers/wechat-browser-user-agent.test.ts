import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { UserAgent } from "../../lib/user-agent.js";
import type { WechatBrowser } from "../../lib/browsers/wechat-browser.js";

type Agent = WechatBrowser;

let useragent: Agent;

describe("UserAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 9_3_1 like Mac OS X) AppleWebKit/601.1.46 (KHTML, like Gecko) Mobile/13E238 MicroMessenger/6.3.16 NetType/WIFI Language/zh_CN'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 9_3_1 like Mac OS X) AppleWebKit/601.1.46 (KHTML, like Gecko) Mobile/13E238 MicroMessenger/6.3.16 NetType/WIFI Language/zh_CN",
    ) as Agent;
  });

  it("should return WechatBrowser", () => {
    expect(useragent.browser()).toEqual("Wechat Browser");
  });

  it("should return '6.3.16' as its version", () => {
    expect(useragent.version()).toEqualRuby("6.3.16");
  });

  it("should return 'iPhone' as its platform", () => {
    expect(useragent.platform()).toEqual("iPhone");
  });

  it("should return 'iOS 9.3.1' as its os", () => {
    expect(useragent.os()).toEqual("iOS 9.3.1");
  });
});

describe("UserAgent: 'Mozilla/5.0 (Linux; Android 4.4.4; MI 4LTE Build/KTU84P) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/37.0.0.0 Mobile MQQBrowser/6.2 TBS/036215 Safari/537.36 MicroMessenger/6.3.16.49_r03ae324.780 NetType/WIFI Language/zh_CN'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Linux; Android 4.4.4; MI 4LTE Build/KTU84P) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/37.0.0.0 Mobile MQQBrowser/6.2 TBS/036215 Safari/537.36 MicroMessenger/6.3.16.49_r03ae324.780 NetType/WIFI Language/zh_CN",
    ) as Agent;
  });

  it("should return WechatBrowser", () => {
    expect(useragent.browser()).toEqual("Wechat Browser");
  });

  it("should return '6.3.16.49_r03ae324.780' as its version", () => {
    expect(useragent.version()).toEqualRuby("6.3.16.49_r03ae324.780");
  });

  it("should return 'Android' as its platform", () => {
    expect(useragent.platform()).toEqual("Android");
  });

  it("should return 'Android 4.4.4' as its os", () => {
    expect(useragent.os()).toEqual("Android 4.4.4");
  });
});

describe("Not well-formed UserAgent: LenovoA658t_TD/1.0 Android 4.0.3 Release/10.01.2012 Browser/WAP2.0 appleWebkit/534.30 MicroMessenger/6.2.4.54_r266a9ba.601 NetType/cmnet Language/zh_CN", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "LenovoA658t_TD/1.0 Android 4.0.3 Release/10.01.2012 Browser/WAP2.0 appleWebkit/534.30 MicroMessenger/6.2.4.54_r266a9ba.601 NetType/cmnet Language/zh_CN",
    ) as Agent;
  });

  it("should return WechatBrowser", () => {
    expect(useragent.browser()).toEqual("Wechat Browser");
  });

  it("should return '6.2.4.54_r266a9ba.601' as its version", () => {
    expect(useragent.version()).toEqualRuby("6.2.4.54_r266a9ba.601");
  });

  it("should return nil as its platform", () => {
    expect(useragent.platform()).toBeNull();
  });

  it("should return nil as its os", () => {
    expect(useragent.os()).toBeNull();
  });
});
