import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { UserAgent } from "../../lib/user-agent.js";
import { Version } from "../../lib/version.js";

import type { Chrome } from "../../lib/browsers/chrome.js";
import type { Edge } from "../../lib/browsers/edge.js";
import type { Gecko } from "../../lib/browsers/gecko.js";
import type { InternetExplorer } from "../../lib/browsers/internet-explorer.js";
import type { Opera } from "../../lib/browsers/opera.js";
import type { Webkit } from "../../lib/browsers/webkit.js";

type Agent = Chrome & Edge & Gecko & InternetExplorer & Opera & Webkit;

let useragent: Agent;

function sharedOperaBrowser(): void {
  it("should return 'Opera' as its browser", () => {
    expect(useragent.browser()).toEqual("Opera");
  });

  it("should return a Version object for version", () => {
    expect(useragent.version()).toBeInstanceOf(Version);
  });
}

describe("UserAgent: 'Opera/9.80 (Windows NT 6.0) Presto/2.12.388 Version/12.14'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Opera/9.80 (Windows NT 6.0) Presto/2.12.388 Version/12.14",
    ) as Agent;
  });

  sharedOperaBrowser();

  it("should return '12.14' as its version", () => {
    expect(useragent.version()).toEqualRuby("12.14");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows Vista' as its os", () => {
    expect(useragent.os()).toEqual("Windows Vista");
  });
});

describe("UserAgent: 'Opera/9.27 (Macintosh; Intel Mac OS X; U; en)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Opera/9.27 (Macintosh; Intel Mac OS X; U; en)") as Agent;
  });

  sharedOperaBrowser();

  it("should return '9.27' as its version", () => {
    expect(useragent.version()).toEqualRuby("9.27");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'Intel Mac OS X' as its os", () => {
    expect(useragent.os()).toEqual("Intel Mac OS X");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("en");
  });
});

describe("UserAgent: 'Opera/9.27 (Windows NT 5.1; U; en)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Opera/9.27 (Windows NT 5.1; U; en)") as Agent;
  });

  sharedOperaBrowser();

  it("should return '9.27' as its version", () => {
    expect(useragent.version()).toEqualRuby("9.27");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows XP' as its os", () => {
    expect(useragent.os()).toEqual("Windows XP");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("en");
  });
});

describe("UserAgent: 'Opera/9.80'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Opera/9.80") as Agent;
  });

  sharedOperaBrowser();

  it("should return '9.80' as its version", () => {
    expect(useragent.version()).toEqualRuby("9.80");
  });

  it("should return nil as its platform", () => {
    expect(useragent.platform()).toBeNull();
  });

  it("should return nil as its os", () => {
    expect(useragent.os()).toBeNull();
  });

  it("should return nil as its localization", () => {
    expect(useragent.localization()).toBeNull();
  });
});

describe("UserAgent: 'Opera/9.80 (Macintosh; Intel Mac OS X; U; en) Presto/2.2.15 Version/10.10'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Opera/9.80 (Macintosh; Intel Mac OS X; U; en) Presto/2.2.15 Version/10.10",
    ) as Agent;
  });

  sharedOperaBrowser();

  it("should return '10.10' as its version", () => {
    expect(useragent.version()).toEqualRuby("10.10");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'Intel Mac OS X' as its os", () => {
    expect(useragent.os()).toEqual("Intel Mac OS X");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("en");
  });
});

describe("UserAgent: 'Opera/9.80 (Windows NT 6.0; U; en) Presto/2.2.15 Version/10.10'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Opera/9.80 (Windows NT 6.0; U; en) Presto/2.2.15 Version/10.10",
    ) as Agent;
  });

  sharedOperaBrowser();

  it("should return '10.10' as its version", () => {
    expect(useragent.version()).toEqualRuby("10.10");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows Vista' as its os", () => {
    expect(useragent.os()).toEqual("Windows Vista");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("en");
  });
});

describe("UserAgent: 'Opera/9.80 (J2ME/MIDP; Opera Mini/9 (Compatible; MSIE:9.0; iPhone; BlackBerry9700; AppleWebKit/24.746; U; en) Presto/2.5.25 Version/10.54'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Opera/9.80 (J2ME/MIDP; Opera Mini/9 (Compatible; MSIE:9.0; iPhone; BlackBerry9700; AppleWebKit/24.746; U; en) Presto/2.5.25 Version/10.54'",
    ) as Agent;
  });

  sharedOperaBrowser();

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBeTruthy();
  });
});

describe("UserAgent: 'Opera/9.80 (J2ME/MIDP; Opera Mini/9.80 (J2ME/23.377; U; en) Presto/2.5.25 Version/10.54'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Opera/9.80 (J2ME/MIDP; Opera Mini/9.80 (J2ME/23.377; U; en) Presto/2.5.25 Version/10.54",
    ) as Agent;
  });

  sharedOperaBrowser();

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBeTruthy();
  });
});

describe("UserAgent: 'Opera/9.80 (J2ME/MIDP; Opera Mini/9.80 (S60; SymbOS; Opera Mobi/23.348; U; en) Presto/2.5.25 Version/10.54'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Opera/9.80 (J2ME/MIDP; Opera Mini/9.80 (S60; SymbOS; Opera Mobi/23.348; U; en) Presto/2.5.25 Version/10.54",
    ) as Agent;
  });

  sharedOperaBrowser();

  it("should return '9.80' as its version", () => {
    expect(useragent.version()).toEqualRuby("9.80");
  });
});

describe("UserAgent: 'Opera/9.80 (iPhone; Opera Mini/7.1.32694/27.1407; U; en) Presto/2.8.119 Version/11.10'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Opera/9.80 (iPhone; Opera Mini/7.1.32694/27.1407; U; en) Presto/2.8.119 Version/11.10",
    ) as Agent;
  });

  sharedOperaBrowser();

  it("should return '7.1.32694' as its version", () => {
    expect(useragent.version()).toEqualRuby("7.1.32694");
  });
});

describe("Opera/9.80 (BREW Opera Mini/6.0.3/27.2354 U es) Presto/2.8.119 240X320 Samsung SCH-U485", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Opera/9.80 (BREW Opera Mini/6.0.3/27.2354 U es) Presto/2.8.119 240X320 Samsung SCH-U485",
    ) as Agent;
  });

  sharedOperaBrowser();

  it("should return '6.0.3' as its version", () => {
    expect(useragent.version()).toEqualRuby("6.0.3");
  });
});

describe("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/41.0.2272.89 Safari/537.36 OPR/28.0.1750.48", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/41.0.2272.89 Safari/537.36 OPR/28.0.1750.48",
    ) as Agent;
  });

  sharedOperaBrowser();

  it("should return '28.0.1750.48' as it's version", () => {
    expect(useragent.version()).toEqualRuby("28.0.1750.48");
  });
});
