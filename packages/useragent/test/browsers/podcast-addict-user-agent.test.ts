import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { UserAgent } from "../../lib/user-agent.js";
import type { PodcastAddict } from "../../lib/browsers/podcast-addict.js";

type Agent = PodcastAddict;

let useragent: Agent;

function sharedPodcastAddict(): void {
  it("returns 'Podcast Addict' as its browser", () => {
    expect(useragent.browser()).toEqual("Podcast Addict");
  });

  it("returns nil as its version", () => {
    expect(useragent.version()).toBeNil();
  });

  it("returns 'Android' as its platform", () => {
    expect(useragent.platform()).toEqual("Android");
  });

  it("returns ':strong' as its security", () => {
    expect(useragent.security()).toEqual("strong");
  });

  it("is a mobile user agent", () => {
    expect(useragent.isMobile()).toBe(true);
  });
}

describe("UserAgent: Podcast Addict - Dalvik/1.6.0 (Linux; U; Android 4.4.2; LG-D631 Build/KOT49I.D63110b)", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Podcast Addict - Dalvik/1.6.0 (Linux; U; Android 4.4.2; LG-D631 Build/KOT49I.D63110b)",
    ) as Agent;
  });

  sharedPodcastAddict();

  it("returns 'Android 4.4.2' as its operating system", () => {
    expect(useragent.os()).toEqual("Android 4.4.2");
  });

  it("returns 'LG-D631' as its device", () => {
    expect(useragent.device()).toEqual("LG-D631");
  });

  it("returns 'KOT49I.D63110b' as its device build", () => {
    expect(useragent.deviceBuild()).toEqual("KOT49I.D63110b");
  });

  it("returns nil as its localization", () => {
    expect(useragent.localization()).toBeNull();
  });
});

describe("UserAgent: Podcast Addict - Dalvik/2.1.0 (Linux; U; Android 5.1; XT1093 Build/LPE23.32-21.3)", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Podcast Addict - Dalvik/2.1.0 (Linux; U; Android 5.1; XT1093 Build/LPE23.32-21.3)",
    ) as Agent;
  });

  sharedPodcastAddict();

  it("returns 'Android 5.1' as its operating system", () => {
    expect(useragent.os()).toEqual("Android 5.1");
  });

  it("returns 'XT1093' as its device", () => {
    expect(useragent.device()).toEqual("XT1093");
  });

  it("returns 'LPE23.32-21.3' as its device build", () => {
    expect(useragent.deviceBuild()).toEqual("LPE23.32-21.3");
  });

  it("returns nil as its localization", () => {
    expect(useragent.localization()).toBeNull();
  });
});

describe("UserAgent: Podcast Addict - Dalvik/2.1.0 (Linux; U; Android M Build/MPZ79M)", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Podcast Addict - Dalvik/2.1.0 (Linux; U; Android M Build/MPZ79M)",
    ) as Agent;
  });

  sharedPodcastAddict();

  it("returns 'Android' as its operating system", () => {
    expect(useragent.os()).toEqual("Android");
  });

  it("returns 'Android M' as its device", () => {
    expect(useragent.device()).toEqual("Android M");
  });

  it("returns 'MPZ79M' as its device build", () => {
    expect(useragent.deviceBuild()).toEqual("MPZ79M");
  });

  it("returns nil as its localization", () => {
    expect(useragent.localization()).toBeNull();
  });
});

describe("UserAgent: Podcast Addict - Mozilla/5.0 (Linux; U; Android 4.2.2; en-ca; ALCATEL ONE TOUCH 6040A Build/JDQ39) AppleWebKit/534.30 (KHTML, like Gecko) Version/4.2 Mobile Safari/534.30", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Podcast Addict - Mozilla/5.0 (Linux; U; Android 4.2.2; en-ca; ALCATEL ONE TOUCH 6040A Build/JDQ39) AppleWebKit/534.30 (KHTML, like Gecko) Version/4.2 Mobile Safari/534.30",
    ) as Agent;
  });

  sharedPodcastAddict();

  it("returns 'Android' as its operating system", () => {
    expect(useragent.os()).toEqual("Android 4.2.2");
  });

  it("returns 'ALCATEL ONE TOUCH 6040A' as its device", () => {
    expect(useragent.device()).toEqual("ALCATEL ONE TOUCH 6040A");
  });

  it("returns 'JDQ39' as its device build", () => {
    expect(useragent.deviceBuild()).toEqual("JDQ39");
  });

  it("returns 'en-ca' as its localization", () => {
    expect(useragent.localization()).toEqual("en-ca");
  });
});
