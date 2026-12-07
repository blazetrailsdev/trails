import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { UserAgent } from "../../lib/user-agent.js";
import type { ITunes } from "../../lib/browsers/itunes.js";

type Agent = ITunes;

let useragent: Agent;

function sharedITunes(): void {
  it("should return 'iTunes' as its browser", () => {
    expect(useragent.browser()).toEqual("iTunes");
  });

  it("should return nil as its security", () => {
    expect(useragent.security()).toBeNull();
  });
}

function sharedITunesRunsOn(platform: string | null, os: string | null): void {
  it(`should return '${platform}' as its platform`, () => {
    expect(useragent.platform()).toEqual(platform);
  });

  it(`should return '${os}' as its OS`, () => {
    expect(useragent.os()).toEqual(os);
  });
}

function sharedITunesHasVersionNumber(version: string | null): void {
  it(`should return '${version}' as its version`, () => {
    expect(useragent.version()).toEqualRuby(version);
  });
}

function sharedITunesHasWebKitBuildNumber(version: string | null): void {
  it(`should return '${version}' as its WebKit build number`, () => {
    expect(useragent.build()).toEqualRuby(version);
  });
}

describe("UserAgent: iTunes/10.6.1 (Macintosh; Intel Mac OS X 10.7.3) AppleWebKit/534.53.11", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "iTunes/10.6.1 (Macintosh; Intel Mac OS X 10.7.3) AppleWebKit/534.53.11",
    ) as Agent;
  });

  sharedITunes();
  sharedITunesRunsOn("Macintosh", "OS X 10.7.3");
  sharedITunesHasVersionNumber("10.6.1");
  sharedITunesHasWebKitBuildNumber("534.53.11");
});

describe("UserAgent: iTunes/12.0.1 (Macintosh; OS X 10.10) AppleWebKit/0600.1.25", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "iTunes/12.0.1 (Macintosh; OS X 10.10) AppleWebKit/0600.1.25",
    ) as Agent;
  });

  sharedITunes();
  sharedITunesRunsOn("Macintosh", "OS X 10.10");
  sharedITunesHasVersionNumber("12.0.1");
  sharedITunesHasWebKitBuildNumber("0600.1.25");

  it("should return 'OS X 10.10' as its full OS", () => {
    expect(useragent.fullOs()).toEqual("OS X 10.10");
  });
});

describe("UserAgent: iTunes/11.1.5 (Windows; Microsoft Windows 7 x64 Business Edition Service Pack 1 (Build 7601)) AppleWebKit/537.60.15", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "iTunes/11.1.5 (Windows; Microsoft Windows 7 x64 Business Edition Service Pack 1 (Build 7601)) AppleWebKit/537.60.15",
    ) as Agent;
  });

  sharedITunes();
  sharedITunesRunsOn("Windows", "Windows 7");
  sharedITunesHasVersionNumber("11.1.5");
  sharedITunesHasWebKitBuildNumber("537.60.15");

  it("should return 'Microsoft Windows 7 x64 Business Edition Service Pack 1 (Build 7601)' as its full OS", () => {
    expect(useragent.fullOs()).toEqual(
      "Microsoft Windows 7 x64 Business Edition Service Pack 1 (Build 7601)",
    );
  });
});

describe("UserAgent: iTunes/12.0.1 (Windows; Microsoft Windows 8 x64 Home Premium Edition (Build 9200)) AppleWebKit/7600.1017.0.24", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "iTunes/12.0.1 (Windows; Microsoft Windows 8 x64 Home Premium Edition (Build 9200)) AppleWebKit/7600.1017.0.24",
    ) as Agent;
  });

  sharedITunes();
  sharedITunesRunsOn("Windows", "Windows 8");
  sharedITunesHasVersionNumber("12.0.1");
  sharedITunesHasWebKitBuildNumber("7600.1017.0.24");

  it("should return 'Microsoft Windows 8 x64 Home Premium Edition (Build 9200)' as its full OS", () => {
    expect(useragent.fullOs()).toEqual("Microsoft Windows 8 x64 Home Premium Edition (Build 9200)");
  });
});

describe("UserAgent: iTunes/12.0.1 (Macintosh; OS X 10.10.1) AppleWebKit/0600.1.25", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "iTunes/12.0.1 (Macintosh; OS X 10.10.1) AppleWebKit/0600.1.25",
    ) as Agent;
  });

  sharedITunes();
  sharedITunesRunsOn("Macintosh", "OS X 10.10.1");
  sharedITunesHasVersionNumber("12.0.1");
  sharedITunesHasWebKitBuildNumber("0600.1.25");
});

describe("UserAgent: iTunes/9.1.1", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("iTunes/9.1.1") as Agent;
  });

  sharedITunes();
  sharedITunesHasVersionNumber("9.1.1");

  it("should return nil for WebKit build number", () => {
    expect(useragent.build()).toBeNull();
  });

  it("should return nil for the OS", () => {
    expect(useragent.os()).toBeNull();
  });

  it("should return nil for the platform", () => {
    expect(useragent.platform()).toBeNull();
  });
});

describe("UserAgent: iTunes/10.7 Downcast/2.8.26.1005", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("iTunes/10.7 Downcast/2.8.26.1005") as Agent;
  });

  sharedITunes();
  sharedITunesHasVersionNumber("10.7");

  it("should return nil for WebKit build number", () => {
    expect(useragent.build()).toBeNull();
  });

  it("should return nil for the OS", () => {
    expect(useragent.os()).toBeNull();
  });

  it("should return nil for the platform", () => {
    expect(useragent.platform()).toBeNull();
  });
});
