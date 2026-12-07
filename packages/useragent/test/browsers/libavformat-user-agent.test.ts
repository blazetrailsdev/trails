import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { UserAgent } from "../../lib/user-agent.js";
import type { Libavformat } from "../../lib/browsers/libavformat.js";

type Agent = Libavformat;

let useragent: Agent;

function sharedLibavformat(): void {
  it("should return 'libavformat' as its browser", () => {
    expect(useragent.browser()).toEqual("libavformat");
  });

  it("should return nil as its OS", () => {
    expect(useragent.os()).toBeNull();
  });

  it("should return nil as its platform", () => {
    expect(useragent.platform()).toBeNull();
  });
}

function sharedLibavformatHasVersionNumber(version: string | null): void {
  it(`should return '${version}' as its version`, () => {
    expect(useragent.version()).toEqualRuby(version);
  });
}

describe("UserAgent: Lavf/56.4.101", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Lavf/56.4.101") as Agent;
  });

  sharedLibavformat();
  sharedLibavformatHasVersionNumber("56.4.101");
});

describe("UserAgent: NSPlayer/4.1.0.3856", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("NSPlayer/4.1.0.3856") as Agent;
  });

  sharedLibavformat();
  sharedLibavformatHasVersionNumber(null);
});
