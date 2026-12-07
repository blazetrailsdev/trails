import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { UserAgent } from "../../lib/user-agent.js";
import { Version } from "../../lib/version.js";
import type { Chrome } from "../../lib/browsers/chrome.js";

type Agent = Chrome;

let useragent: Agent;

function sharedIronBrowser(): void {
  it("should return 'Iron' as its browser", () => {
    expect(useragent.browser()).toEqual("Iron");
  });

  it("should return a Version object for version", () => {
    expect(useragent.version()).toBeInstanceOf(Version);
  });
}

describe("UserAgent: 'Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.4 (KHTML, like Gecko) Chrome/22.0.1250.0 Iron/22.0.2150.0 Safari/537.4'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.4 (KHTML, like Gecko) Chrome/22.0.1250.0 Iron/22.0.2150.0 Safari/537.4",
    ) as Agent;
  });

  sharedIronBrowser();

  it("should return '22.0.1250.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("22.0.1250.0");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows 7' as its os", () => {
    expect(useragent.os()).toEqual("Windows 7");
  });
});

describe("UserAgent: 'Mozilla/5.0 (X11; U; Linux amd64) Iron/21.0.1200.0 Chrome/21.0.1200.0 Safari/537.1'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (X11; U; Linux amd64) Iron/21.0.1200.0 Chrome/21.0.1200.0 Safari/537.1",
    ) as Agent;
  });

  sharedIronBrowser();

  it("should return '21.0.1200.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("21.0.1200.0");
  });

  it("should return 'X11' as its platform", () => {
    expect(useragent.platform()).toEqual("X11");
  });

  it("should return 'Linux amd' as its os", () => {
    expect(useragent.os()).toEqual("Linux amd64");
  });
});
