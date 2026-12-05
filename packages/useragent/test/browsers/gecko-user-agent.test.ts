import type {} from "@blazetrails/vitest-matchers";
import { NoMethodError } from "@blazetrails/ruby-compat";
import { beforeEach, describe, expect, it } from "vitest";
import { UserAgent } from "../../lib/user-agent.js";

import type { Chrome } from "../../lib/browsers/chrome.js";
import type { Edge } from "../../lib/browsers/edge.js";
import type { Gecko } from "../../lib/browsers/gecko.js";
import type { InternetExplorer } from "../../lib/browsers/internet-explorer.js";
import type { Opera } from "../../lib/browsers/opera.js";
import type { Webkit } from "../../lib/browsers/webkit.js";

type Agent = Chrome & Edge & Gecko & InternetExplorer & Opera & Webkit;

let useragent: Agent;

function sharedFirefoxBrowser(): void {
  it("should return 'Firefox' as its browser", () => {
    expect(useragent.browser()).toEqual("Firefox");
  });

  it("should return :strong as its security", () => {
    expect(useragent.security()).toBe("strong");
  });
}

describe("Mozilla/5.0 (Macintosh; Intel Mac OS X 10.6; rv:2.0b8) Gecko/20100101 Firefox/4.0b8", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.6; rv:2.0b8) Gecko/20100101 Firefox/4.0b8",
    ) as Agent;
  });

  sharedFirefoxBrowser();

  it("should return '4.0b8' as its version", () => {
    expect(useragent.version()).toEqualRuby("4.0b8");
  });

  it("should return '20100101' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20100101");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X 10.6' as its os", () => {
    expect(useragent.os()).toEqual("OS X 10.6");
  });

  it("should return nil as its localization", () => {
    expect(useragent.localization()).toBeNull();
  });

  it("not to be mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10.6; en-US; rv:1.9.2.13) Gecko/20101203 Firefox/3.6.13", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10.6; en-US; rv:1.9.2.13) Gecko/20101203 Firefox/3.6.13",
    ) as Agent;
  });

  sharedFirefoxBrowser();

  it("should return '3.6.13' as its version", () => {
    expect(useragent.version()).toEqualRuby("3.6.13");
  });

  it("should return '20101203' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20101203");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X 10.6' as its os", () => {
    expect(useragent.os()).toEqual("OS X 10.6");
  });

  it("should return 'en-US' as its localization", () => {
    expect(useragent.localization()).toEqual("en-US");
  });

  it("not to be mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (X11; U; Linux i686; en-US; rv:1.9.0.1) Gecko/2008070206 Firefox/3.0.1'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (X11; U; Linux i686; en-US; rv:1.9.0.1) Gecko/2008070206 Firefox/3.0.1",
    ) as Agent;
  });

  sharedFirefoxBrowser();

  it("should return '3.0.1' as its version", () => {
    expect(useragent.version()).toEqualRuby("3.0.1");
  });

  it("should return '2008070206' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("2008070206");
  });

  it("should return 'X11' as its platform", () => {
    expect(useragent.platform()).toEqual("X11");
  });

  it("should return 'Linux i686' as its os", () => {
    expect(useragent.os()).toEqual("Linux i686");
  });

  it("should return 'en-US' as its localization", () => {
    expect(useragent.localization()).toEqual("en-US");
  });

  it("not to be mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:27.0) Gecko/20100101 Firefox/27.0'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (X11; Linux x86_64; rv:27.0) Gecko/20100101 Firefox/27.0",
    ) as Agent;
  });

  sharedFirefoxBrowser();

  it("should return '27.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("27.0");
  });

  it("should return '20100101' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20100101");
  });

  it("should return 'X11' as its platform", () => {
    expect(useragent.platform()).toEqual("X11");
  });

  it("should return 'Linux x86_64' as its os", () => {
    expect(useragent.os()).toEqual("Linux x86_64");
  });

  it("not to be mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en-US; rv:1.8.1.14) Gecko/20080404 Firefox/2.0.0.14'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en-US; rv:1.8.1.14) Gecko/20080404 Firefox/2.0.0.14",
    ) as Agent;
  });

  sharedFirefoxBrowser();

  it("should return '2.0.0.14' as its version", () => {
    expect(useragent.version()).toEqualRuby("2.0.0.14");
  });

  it("should return '20080404' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20080404");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X' as its os", () => {
    expect(useragent.os()).toEqual("OS X");
  });

  it("should return 'en-US' as its localization", () => {
    expect(useragent.localization()).toEqual("en-US");
  });
});

describe("UserAgent: 'Mozilla/5.0 (Windows; U; Windows NT 5.1; en-US; rv:1.8.1.14) Gecko/20080404 Firefox/2.0.0.14'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows; U; Windows NT 5.1; en-US; rv:1.8.1.14) Gecko/20080404 Firefox/2.0.0.14",
    ) as Agent;
  });

  sharedFirefoxBrowser();

  it("should return '2.0.0.14' as its version", () => {
    expect(useragent.version()).toEqualRuby("2.0.0.14");
  });

  it("should return '20080404' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20080404");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows XP' as its os", () => {
    expect(useragent.os()).toEqual("Windows XP");
  });

  it("should return 'en-US' as its localization", () => {
    expect(useragent.localization()).toEqual("en-US");
  });
});

describe("UserAgent: 'Mozilla/5.0 (Windows NT 6.1; WOW64; rv:16.0.1) Gecko/20121011 Firefox/16.0.1'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.1; WOW64; rv:16.0.1) Gecko/20121011 Firefox/16.0.1",
    ) as Agent;
  });

  sharedFirefoxBrowser();

  it("should return '16.0.1' as its version", () => {
    expect(useragent.version()).toEqualRuby("16.0.1");
  });

  it("should return '20121011' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20121011");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows 7' as its os", () => {
    expect(useragent.os()).toEqual("Windows 7");
  });

  it("should return nil as its localization", () => {
    expect(useragent.localization()).toBeNull();
  });
});

describe("UserAgent: 'Mozilla/5.0 (Windows NT 6.1; Win64; rv:16.0.1) Gecko/20121011 Firefox/16.0.1'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.1; Win64; rv:16.0.1) Gecko/20121011 Firefox/16.0.1",
    ) as Agent;
  });

  sharedFirefoxBrowser();

  it("should return '16.0.1' as its version", () => {
    expect(useragent.version()).toEqualRuby("16.0.1");
  });

  it("should return '20121011' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20121011");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows 7' as its os", () => {
    expect(useragent.os()).toEqual("Windows 7");
  });

  it("should return nil as its localization", () => {
    expect(useragent.localization()).toBeNull();
  });
});

describe("Mozilla/5.0 (Windows NT 5.1; rv:17.0) Gecko/20100101 Firefox/17.0", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 5.1; rv:17.0) Gecko/20100101 Firefox/17.0",
    ) as Agent;
  });

  sharedFirefoxBrowser();

  it("should return '17.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("17.0");
  });

  it("should return '20100101' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20100101");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows XP' as its os", () => {
    expect(useragent.os()).toEqual("Windows XP");
  });

  it("should return nil as its localization", () => {
    expect(useragent.localization()).toBeNull();
  });
});

describe("UserAgent: Mozilla/5.0 (Windows NT 6.1; rv:17.0) Gecko/20100101 Firefox/17.0", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.1; rv:17.0) Gecko/20100101 Firefox/17.0",
    ) as Agent;
  });

  sharedFirefoxBrowser();

  it("should return '17.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("17.0");
  });

  it("should return '20100101' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20100101");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows 7' as its os", () => {
    expect(useragent.os()).toEqual("Windows 7");
  });

  it("should return nil as its localization", () => {
    expect(useragent.localization()).toBeNull();
  });
});

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; PPC Mac OS X Mach-O; en-US; rv:1.8.0.12) Gecko/20070508 Firefox/1.5.0.12'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; PPC Mac OS X Mach-O; en-US; rv:1.8.0.12) Gecko/20070508 Firefox/1.5.0.12",
    ) as Agent;
  });

  sharedFirefoxBrowser();

  it("should return '1.5.0.12' as its version", () => {
    expect(useragent.version()).toEqualRuby("1.5.0.12");
  });

  it("should return '20070508' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20070508");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'PPC Mac OS X Mach-O' as its os", () => {
    expect(useragent.os()).toEqual("OS X");
  });

  it("should return 'en-US' as its localization", () => {
    expect(useragent.localization()).toEqual("en-US");
  });
});

describe("UserAgent: 'Mozilla/5.0 (Windows; U; Windows NT 5.1; en-US; rv:1.8.0.12) Gecko/20070508 Firefox/1.5.0.12'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows; U; Windows NT 5.1; en-US; rv:1.8.0.12) Gecko/20070508 Firefox/1.5.0.12",
    ) as Agent;
  });

  sharedFirefoxBrowser();

  it("should return '1.5.0.12' as its version", () => {
    expect(useragent.version()).toEqualRuby("1.5.0.12");
  });

  it("should return '20070508' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20070508");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows XP' as its os", () => {
    expect(useragent.os()).toEqual("Windows XP");
  });

  it("should return 'en-US' as its localization", () => {
    expect(useragent.localization()).toEqual("en-US");
  });
});

describe("UserAgent: 'Mozilla/5.0 (X11; U; Linux i686; en-US; rv:1.8.0.4) Gecko/20060612 Firefox/1.5.0.4 Flock/0.7.0.17.1'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (X11; U; Linux i686; en-US; rv:1.8.0.4) Gecko/20060612 Firefox/1.5.0.4 Flock/0.7.0.17.1",
    ) as Agent;
  });

  sharedFirefoxBrowser();

  it("should return '1.5.0.4' as its version", () => {
    expect(useragent.version()).toEqualRuby("1.5.0.4");
  });

  it("should return '20060612' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20060612");
  });

  it("should return 'X11' as its platform", () => {
    expect(useragent.platform()).toEqual("X11");
  });

  it("should return 'Linux i686' as its os", () => {
    expect(useragent.os()).toEqual("Linux i686");
  });

  it("should return 'en-US' as its localization", () => {
    expect(useragent.localization()).toEqual("en-US");
  });
});

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en; rv:1.8.1.14) Gecko/20080409 Camino/1.6 (like Firefox/2.0.0.14)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en; rv:1.8.1.14) Gecko/20080409 Camino/1.6 (like Firefox/2.0.0.14)",
    ) as Agent;
  });

  it("should return 'Camino' as its browser", () => {
    expect(useragent.browser()).toEqual("Camino");
  });

  it("should return '1.6' as its version", () => {
    expect(useragent.version()).toEqualRuby("1.6");
  });

  it("should return '20080409' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20080409");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X' as its os", () => {
    expect(useragent.os()).toEqual("OS X");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("en");
  });
});

describe("UserAgent: Mozilla/5.0 (X11; U; Linux i686; en-US; rv:1.8.1) Gecko/20061024 Iceweasel/2.0 (Debian-2.0+dfsg-1)", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (X11; U; Linux i686; en-US; rv:1.8.1) Gecko/20061024 Iceweasel/2.0 (Debian-2.0+dfsg-1)",
    ) as Agent;
  });

  it("should return 'Iceweasel' as its browser", () => {
    expect(useragent.browser()).toEqual("Iceweasel");
  });

  it("should return '2.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("2.0");
  });

  it("should return '20061024' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20061024");
  });

  it("should return 'X11' as its platform", () => {
    expect(useragent.platform()).toEqual("X11");
  });

  it("should return 'Linux i686' as its os", () => {
    expect(useragent.os()).toEqual("Linux i686");
  });

  it("should return 'en-US' as its localization", () => {
    expect(useragent.localization()).toEqual("en-US");
  });
});

describe("UserAgent: Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10.6; en-US; rv:1.9.1.4) Gecko/20091017 SeaMonkey/2.0", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10.6; en-US; rv:1.9.1.4) Gecko/20091017 SeaMonkey/2.0",
    ) as Agent;
  });

  it("should return 'Seamonkey' as its browser", () => {
    expect(useragent.browser()).toEqual("Seamonkey");
  });

  it("should return '2.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("2.0");
  });

  it("should return '20091017' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20091017");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X 10.6' as its os", () => {
    expect(useragent.os()).toEqual("OS X 10.6");
  });

  it("should return 'en-US' as its localization", () => {
    expect(useragent.localization()).toEqual("en-US");
  });
});

describe("Mozilla/5.0 (Android; Mobile; rv:19.0) Gecko/19.0 Firefox/19.0", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Android; Mobile; rv:19.0) Gecko/19.0 Firefox/19.0",
    ) as Agent;
  });

  sharedFirefoxBrowser();

  it("returns true for mobile?", () => {
    expect(useragent.isMobile()).toBe(true);
  });

  it("returns 'Android' as the platform", () => {
    expect(useragent.platform()).toEqual("Android");
  });

  it("returns 'Android' as the operating system", () => {
    expect(useragent.os()).toEqual("Android");
  });
});

describe("Mozilla/5.0 (Mobile; rv:41.0) Gecko/41.0 Firefox/41.0", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Mozilla/5.0 (Mobile; rv:41.0) Gecko/41.0 Firefox/41.0") as Agent;
  });

  sharedFirefoxBrowser();

  it("returns true for mobile?", () => {
    expect(useragent.isMobile()).toBe(true);
  });

  it("returns nil as the platform", () => {
    expect(useragent.platform()).toBeNull();
  });

  it("returns nil as the operating system", () => {
    expect(useragent.os()).toBeNull();
  });
});

describe("Mozilla/5.0 (Windows; U; Windows NT 5.1; en-US; rv:x.x.x) Gecko/20041107 Firefox/x.x", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows; U; Windows NT 5.1; en-US; rv:x.x.x) Gecko/20041107 Firefox/x.x",
    ) as Agent;
  });

  sharedFirefoxBrowser();

  it("should return 'x.x' as its version", () => {
    expect(useragent.version()).toEqualRuby("x.x");
  });

  it("should return '20041107' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20041107");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows XP' as its os", () => {
    expect(useragent.os()).toEqual("Windows XP");
  });
});

function sharedPalemoonBrowser(): void {
  it("should return 'PaleMoon' as its browser", () => {
    expect(useragent.browser()).toEqual("PaleMoon");
  });
}

describe("Mozilla/5.0 (Windows NT 6.1; WOW64; rv:24.7) Gecko/20140802 Firefox/24.7 PaleMoon/24.7.1", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.1; WOW64; rv:24.7) Gecko/20140802 Firefox/24.7 PaleMoon/24.7.1",
    ) as Agent;
  });

  sharedPalemoonBrowser();

  it("should return '24.7.1' as its version", () => {
    expect(useragent.version()).toEqualRuby("24.7.1");
  });

  it("should return '20140802' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20140802");
  });

  it("should return '24.7' as its firefox version", () => {
    expect(useragent.methodMissing("firefox").version).toEqualRuby("24.7");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows 7' as its os", () => {
    expect(useragent.os()).toEqual("Windows 7");
  });
});

describe("Mozilla/5.0 (Windows NT 6.1; WOW64; rv:25.0) Gecko/20141001 PaleMoon/25.0.0", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.1; WOW64; rv:25.0) Gecko/20141001 PaleMoon/25.0.0",
    ) as Agent;
  });

  sharedPalemoonBrowser();

  it("should return '25.0.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("25.0.0");
  });

  it("should return '20141001' as its gecko version", () => {
    expect(useragent.methodMissing("gecko").version).toEqualRuby("20141001");
  });

  it("should return '24.7' as its firefox version", () => {
    expect(() => useragent.methodMissing("firefox")).toThrow(NoMethodError);
  });
});
