import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { UserAgent } from "../../lib/user-agent.js";
import type { Chrome } from "../../lib/browsers/chrome.js";
import type { Webkit } from "../../lib/browsers/webkit.js";

type Agent = Chrome & Webkit;

let useragent: Agent;

describe("UserAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    ) as Agent;
  });

  it("expect(@useragent).to be_bot", () => {
    expect(useragent.isBot()).toBeTruthy();
  });
});

describe("UserAgent: 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    ) as Agent;
  });

  it("expect(@useragent).to be_bot", () => {
    expect(useragent.isBot()).toBeTruthy();
  });
});

describe("UserAgent: 'Twitterbot/1.0'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Twitterbot/1.0") as Agent;
  });

  it("expect(@useragent).to be_bot", () => {
    expect(useragent.isBot()).toBeTruthy();
  });
});

describe("UserAgent: Mozilla/5.0 (iPhone; CPU iPhone OS 8_1 like Mac OS X) AppleWebKit/600.1.4 (KHTML, like Gecko) Version/8.0 Mobile/12B411 Safari/600.1.4 (compatible; YandexMobileBot/3.0; +http://yandex.com/bots)", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 8_1 like Mac OS X) AppleWebKit/600.1.4 (KHTML, like Gecko) Version/8.0 Mobile/12B411 Safari/600.1.4 (compatible; YandexMobileBot/3.0; +http://yandex.com/bots)",
    ) as Agent;
  });

  it("expect(@useragent).to be_bot", () => {
    expect(useragent.isBot()).toBeTruthy();
  });
});

describe("UserAgent: Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/41.0.2272.96 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/41.0.2272.96 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    ) as Agent;
  });

  it("expect(@useragent).to be_bot", () => {
    expect(useragent.isBot()).toBeTruthy();
  });
});
