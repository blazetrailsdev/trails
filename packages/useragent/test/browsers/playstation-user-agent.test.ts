import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { UserAgent } from "../../lib/user-agent.js";
import type { PlayStation } from "../../lib/browsers/playstation.js";

type Agent = PlayStation;

let useragent: Agent;

function sharedPlayStation3(): void {
  it("returns 'PlayStation 3' as its platform", () => {
    expect(useragent.platform()).toEqual("PlayStation 3");
  });

  it("returns 'PS3 Internet Browser' as its browser", () => {
    expect(useragent.browser()).toEqual("PS3 Internet Browser");
  });

  it("returns false for mobile?", () => {
    expect(useragent.isMobile()).toBe(false);
  });
}

describe("UserAgent: Mozilla/5.0 (PLAYSTATION 3 4.75) AppleWebKit/531.22.8 (KHTML, like Gecko)", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (PLAYSTATION 3 4.75) AppleWebKit/531.22.8 (KHTML, like Gecko)",
    ) as Agent;
  });

  sharedPlayStation3();

  it("returns 'PLAYSTATION 3 4.75' as its operating system", () => {
    expect(useragent.os()).toEqual("PLAYSTATION 3 4.75");
  });

  it("returns 4.75 as its version", () => {
    expect(useragent.version()!.toA()).toEqual([4, 75]);
  });
});

describe("UserAgent: Mozilla/5.0 (PLAYSTATION 3; 1.00)", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Mozilla/5.0 (PLAYSTATION 3; 1.00)") as Agent;
  });

  sharedPlayStation3();

  it("returns 'PLAYSTATION 3 1.00' as its operating system", () => {
    expect(useragent.os()).toEqual("PLAYSTATION 3 1.00");
  });

  it("returns 1.0 as its version", () => {
    expect(useragent.version()!.toA()).toEqual([1, 0]);
  });
});

describe("UserAgent: Mozilla/5.0 (PlayStation Vita 3.52) AppleWebKit/537.73 (KHTML, like Gecko) Silk/3.2", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (PlayStation Vita 3.52) AppleWebKit/537.73 (KHTML, like Gecko) Silk/3.2",
    ) as Agent;
  });

  it("returns 'Silk' as its browser", () => {
    expect(useragent.browser()).toEqual("Silk");
  });

  it("returns 'PlayStation Vita' as its platform", () => {
    expect(useragent.platform()).toEqual("PlayStation Vita");
  });

  it("returns 'PlayStation Vita 3.52' as its operating system", () => {
    expect(useragent.os()).toEqual("PlayStation Vita 3.52");
  });

  it("returns 3.2 as its version", () => {
    expect(useragent.version()!.toA()).toEqual([3, 2]);
  });

  it("returns true for mobile?", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});

describe("UserAgent: Mozilla/5.0 (PlayStation 4 2.57) AppleWebKit/537.73 (KHTML, like Gecko)", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (PlayStation 4 2.57) AppleWebKit/537.73 (KHTML, like Gecko)",
    ) as Agent;
  });

  it("returns 'PS4 Internet Browser' as its browser", () => {
    expect(useragent.browser()).toEqual("PS4 Internet Browser");
  });

  it("returns 'PlayStation 4' as its platform", () => {
    expect(useragent.platform()).toEqual("PlayStation 4");
  });

  it("returns 'PlayStation 4 2.57' as its operating system", () => {
    expect(useragent.os()).toEqual("PlayStation 4 2.57");
  });

  it("returns 2.57 as its version", () => {
    expect(useragent.version()!.toA()).toEqual([2, 57]);
  });

  it("returns false for mobile?", () => {
    expect(useragent.isMobile()).toBe(false);
  });
});
