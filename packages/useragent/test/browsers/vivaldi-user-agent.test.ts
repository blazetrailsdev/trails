import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { UserAgent } from "../../lib/user-agent.js";
import type { Vivaldi } from "../../lib/browsers/vivaldi.js";

type Agent = Vivaldi;

let useragent: Agent;

function sharedVivaldiBrowser(): void {
  it("should return 'Vivaldi' as its browser", () => {
    expect(useragent.browser()).toEqual("Vivaldi");
  });
}

describe("UserAgent: 'Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/51.0.2704.103 Safari/537.36 Vivaldi/1.2.490.43'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/51.0.2704.103 Safari/537.36 Vivaldi/1.2.490.43",
    ) as Agent;
  });

  sharedVivaldiBrowser();

  it("should return '1.2.490.43' as its version", () => {
    expect(useragent.version()).toEqualRuby("1.2.490.43");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows 7' as its os", () => {
    expect(useragent.os()).toEqual("Windows 7");
  });
});

describe("UserAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/51.0.2704.103 Safari/537.36 Vivaldi/1.2.490.43'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/51.0.2704.103 Safari/537.36 Vivaldi/1.2.490.43",
    ) as Agent;
  });

  sharedVivaldiBrowser();

  it("should return '1.2.490.43' as its version", () => {
    expect(useragent.version()).toEqualRuby("1.2.490.43");
  });

  it("should return 'X11' as its platform", () => {
    expect(useragent.platform()).toEqual("X11");
  });

  it("should return 'Linux x86_64' as its os", () => {
    expect(useragent.os()).toEqual("Linux x86_64");
  });
});
