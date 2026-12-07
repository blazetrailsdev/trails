import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { UserAgent } from "../../lib/user-agent.js";
import type { AppleCoreMedia } from "../../lib/browsers/apple-core-media.js";

type Agent = AppleCoreMedia;

let useragent: Agent;

function sharedAppleCoreMedia(): void {
  it("should return 'AppleCoreMedia' as its browser", () => {
    expect(useragent.browser()).toEqual("AppleCoreMedia");
  });
}

function sharedAppleCoreMediaRunsOn(platform: string | null, os: string | null): void {
  it(`should return '${platform}' as its platform`, () => {
    expect(useragent.platform()).toEqual(platform);
  });

  it(`should return '${os}' as its OS`, () => {
    expect(useragent.os()).toEqual(os);
  });
}

function sharedAppleCoreMediaHasVersionNumber(version: string | null): void {
  it(`should return '${version}' as its version`, () => {
    expect(useragent.version()).toEqualRuby(version);
  });
}

function sharedAppleCoreMediaHasLocalization(locale: string | null): void {
  it(`should return '${locale}' as its localization`, () => {
    expect(useragent.localization()).toEqual(locale);
  });
}

function sharedAppleCoreMediaHasStrongEncryption(): void {
  it("should return ':strong' as its security", () => {
    expect(useragent.security()).toEqual("strong");
  });
}

describe("UserAgent: AppleCoreMedia/1.0.0.12B435 (iPhone; U; CPU OS 8_1_1 like Mac OS X; en_us)", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "AppleCoreMedia/1.0.0.12B435 (iPhone; U; CPU OS 8_1_1 like Mac OS X; en_us)",
    ) as Agent;
  });

  sharedAppleCoreMedia();
  sharedAppleCoreMediaRunsOn("iPhone", "iOS 8.1.1");
  sharedAppleCoreMediaHasVersionNumber("1.0.0.12B435");
  sharedAppleCoreMediaHasLocalization("en_us");
  sharedAppleCoreMediaHasStrongEncryption();
});

describe("UserAgent: AppleCoreMedia/1.0.0.10B400 (iPod; U; CPU OS 6_1_5 like Mac OS X; en_us)", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "AppleCoreMedia/1.0.0.10B400 (iPod; U; CPU OS 6_1_5 like Mac OS X; en_us)",
    ) as Agent;
  });

  sharedAppleCoreMedia();
  sharedAppleCoreMediaRunsOn("iPod", "iOS 6.1.5");
  sharedAppleCoreMediaHasVersionNumber("1.0.0.10B400");
  sharedAppleCoreMediaHasLocalization("en_us");
  sharedAppleCoreMediaHasStrongEncryption();
});

describe("UserAgent: AppleCoreMedia/1.0.0.11D257 (iPad; U; CPU OS 7_1_2 like Mac OS X; en_gb)", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "AppleCoreMedia/1.0.0.11D257 (iPad; U; CPU OS 7_1_2 like Mac OS X; en_gb)",
    ) as Agent;
  });

  sharedAppleCoreMedia();
  sharedAppleCoreMediaRunsOn("iPad", "iOS 7.1.2");
  sharedAppleCoreMediaHasVersionNumber("1.0.0.11D257");
  sharedAppleCoreMediaHasLocalization("en_gb");
  sharedAppleCoreMediaHasStrongEncryption();
});

describe("UserAgent: AppleCoreMedia/1.0.0.11D257 (iPhone; U; CPU OS 7_1_2 like Mac OS X; en_us)", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "AppleCoreMedia/1.0.0.11D257 (iPhone; U; CPU OS 7_1_2 like Mac OS X; en_us)",
    ) as Agent;
  });

  sharedAppleCoreMedia();
  sharedAppleCoreMediaRunsOn("iPhone", "iOS 7.1.2");
  sharedAppleCoreMediaHasVersionNumber("1.0.0.11D257");
  sharedAppleCoreMediaHasLocalization("en_us");
  sharedAppleCoreMediaHasStrongEncryption();
});
