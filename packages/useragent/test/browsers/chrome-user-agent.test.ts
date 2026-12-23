import type {} from "@blazetrails/vitest-matchers";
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

function sharedChromeBrowser(): void {
  it("should return 'Chrome' as its browser", () => {
    expect(useragent.browser()).toEqual("Chrome");
  });
}

describe("UserAgent: 'Mozilla/5.0 (Windows NT 6.2; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/30.0.1599.17 Safari/537.36'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.2; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/30.0.1599.17 Safari/537.36",
    ) as Agent;
  });

  sharedChromeBrowser();

  it("should return '30.0.1599.17' as its version", () => {
    expect(useragent.version()).toEqualRuby("30.0.1599.17");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows 8' as its os", () => {
    expect(useragent.os()).toEqual("Windows 8");
  });
});

describe("UserAgent: 'Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/29.0.1547.62 Safari/537.36'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/29.0.1547.62 Safari/537.36",
    ) as Agent;
  });

  sharedChromeBrowser();

  it("should return '29.0.1547.62' as its version", () => {
    expect(useragent.version()).toEqualRuby("29.0.1547.62");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows 7' as its os", () => {
    expect(useragent.os()).toEqual("Windows 7");
  });
});

describe("UserAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/29.0.1547.57 Safari/537.36'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/29.0.1547.57 Safari/537.36",
    ) as Agent;
  });

  sharedChromeBrowser();

  it("should return '29.0.1547.57' as its version", () => {
    expect(useragent.version()).toEqualRuby("29.0.1547.57");
  });

  it("should return 'X11' as its platform", () => {
    expect(useragent.platform()).toEqual("X11");
  });

  it("should return 'Linux x86_64' as its os", () => {
    expect(useragent.os()).toEqual("Linux x86_64");
  });
});

describe("UserAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 6_1_3 like Mac OS X) AppleWebKit/536.26 (KHTML, like Gecko) CriOS/28.0.1500.16 Mobile/10B329 Safari/8536.25'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 6_1_3 like Mac OS X) AppleWebKit/536.26 (KHTML, like Gecko) CriOS/28.0.1500.16 Mobile/10B329 Safari/8536.25",
    ) as Agent;
  });

  sharedChromeBrowser();

  it("should return '536.26' as its build", () => {
    expect(useragent.build()).toEqualRuby("536.26");
  });

  it("should return '28.0.1500.16' as its version", () => {
    expect(useragent.version()).toEqualRuby("28.0.1500.16");
  });

  it("should return '536.26' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("536.26");
  });

  it("should return 'iPhone' as its platform", () => {
    expect(useragent.platform()).toEqual("iPhone");
  });

  it("should return 'iOS 6.1.3' as its os", () => {
    expect(useragent.os()).toEqual("iOS 6.1.3");
  });

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBeTruthy();
  });
});

describe("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_8_2) AppleWebKit/537.17 (KHTML, like Gecko) Chrome/24.0.1312.40 Safari/537.17", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_8_2) AppleWebKit/537.17 (KHTML, like Gecko) Chrome/24.0.1312.40 Safari/537.17",
    ) as Agent;
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X 10.8.2' as its os", () => {
    expect(useragent.os()).toEqual("OS X 10.8.2");
  });
});

describe("UserAgent: 'Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/535.19 (KHTML, like Gecko) Chrome/18.0.1025.168 Safari/535.19'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/535.19 (KHTML, like Gecko) Chrome/18.0.1025.168 Safari/535.19",
    ) as Agent;
  });

  sharedChromeBrowser();

  it("should return '535.19' as its build", () => {
    expect(useragent.build()).toEqualRuby("535.19");
  });

  it("should return '18.0.1025.168' as its version", () => {
    expect(useragent.version()).toEqualRuby("18.0.1025.168");
  });

  it("should return '535.19' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("535.19");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows 7' as its os", () => {
    expect(useragent.os()).toEqual("Windows 7");
  });
});

describe("Mozilla/5.0 (Linux; Android 4.2; Nexus 7 Build/JOP40C) AppleWebKit/535.19 (KHTML, like Gecko) Chrome/18.0.1025.166 Safari/535.19", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Linux; Android 4.2; Nexus 7 Build/JOP40C) AppleWebKit/535.19 (KHTML, like Gecko) Chrome/18.0.1025.166 Safari/535.19",
    ) as Agent;
  });

  it("should return 'Chrome' as its browser", () => {
    expect(useragent.browser()).toEqual("Chrome");
  });

  it("should return 'Android' as its platform", () => {
    expect(useragent.platform()).toEqual("Android");
  });

  it("should return 'Android 4.2' as its os", () => {
    expect(useragent.os()).toEqual("Android 4.2");
  });

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBeTruthy();
  });
});

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_5; en-US) AppleWebKit/534.16 (KHTML, like Gecko) Chrome/10.0.639.0 Safari/534.16'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_5; en-US) AppleWebKit/534.16 (KHTML, like Gecko) Chrome/10.0.639.0 Safari/534.16",
    ) as Agent;
  });

  sharedChromeBrowser();

  it("should return '534.16' as its build", () => {
    expect(useragent.build()).toEqualRuby("534.16");
  });

  it("should return '10.0.639.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("10.0.639.0");
  });

  it("should return '534.16' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("534.16");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X 10.6.5' as its os", () => {
    expect(useragent.os()).toEqual("OS X 10.6.5");
  });

  it("should return 'en-US' as its localization", () => {
    expect(useragent.localization()).toEqual("en-US");
  });

  it("should be greater than Chrome 8.0", () => {
    const other = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_5; en-US) AppleWebKit/534.10 (KHTML, like Gecko) Chrome/8.0.552.231 Safari/534.10",
    );
    expect(useragent).toBeComparedTo(">", other);
  });

  it("should not be less than Chrome 8.0", () => {
    const other = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_5; en-US) AppleWebKit/534.10 (KHTML, like Gecko) Chrome/8.0.552.231 Safari/534.10",
    );
    expect(useragent).not.toBeComparedTo("<", other);
  });
});

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_5; en-US) AppleWebKit/534.10 (KHTML, like Gecko) Chrome/8.0.552.231 Safari/534.10'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_5; en-US) AppleWebKit/534.10 (KHTML, like Gecko) Chrome/8.0.552.231 Safari/534.10",
    ) as Agent;
  });

  sharedChromeBrowser();

  it("should return '534.10' as its build", () => {
    expect(useragent.build()).toEqualRuby("534.10");
  });

  it("should return '8.0.552.231' as its version", () => {
    expect(useragent.version()).toEqualRuby("8.0.552.231");
  });

  it("should return '534.10' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("534.10");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X 10.6.5' as its os", () => {
    expect(useragent.os()).toEqual("OS X 10.6.5");
  });

  it("should return 'en-US' as its localization", () => {
    expect(useragent.localization()).toEqual("en-US");
  });
});

describe("UserAgent: 'Mozilla/5.0 AppleWebKit/534.10 Chrome/8.0.552.215 Safari/534.10'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 AppleWebKit/534.10 Chrome/8.0.552.215 Safari/534.10",
    ) as Agent;
  });

  sharedChromeBrowser();

  it("should return '534.10' as its build", () => {
    expect(useragent.build()).toEqualRuby("534.10");
  });

  it("should return '8.0.552.215' as its version", () => {
    expect(useragent.version()).toEqualRuby("8.0.552.215");
  });

  it("should return '534.10' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("534.10");
  });

  it("should return nil as its platform", () => {
    expect(useragent.platform()).toBeNull();
  });

  it("should return nil as its os", () => {
    expect(useragent.os()).toBeNull();
  });
});

describe("UserAgent: 'Mozilla/5.0 (Windows; U; Windows NT 6.1; en-US) AppleWebKit/533.2 (KHTML, like Gecko) Chrome/6.0'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows; U; Windows NT 6.1; en-US) AppleWebKit/533.2 (KHTML, like Gecko) Chrome/6.0",
    ) as Agent;
  });

  sharedChromeBrowser();

  it("should return '533.2' as its build", () => {
    expect(useragent.build()).toEqualRuby("533.2");
  });

  it("should return '6.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("6.0");
  });

  it("should return '533.2' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("533.2");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });

  it("should return 'Windows 7' as its os", () => {
    expect(useragent.os()).toEqual("Windows 7");
  });

  it("should return 'en-US' as its localization", () => {
    expect(useragent.localization()).toEqual("en-US");
  });
});

describe("UserAgent: 'Mozilla/5.0 (Windows; U; Windows NT 5.1; en-US) AppleWebKit/525.13 (KHTML, like Gecko) Chrome/0.0.2 Safari/525.13'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows; U; Windows NT 5.1; en-US) AppleWebKit/525.13 (KHTML, like Gecko) Chrome/0.0.2 Safari/525.13",
    ) as Agent;
  });

  sharedChromeBrowser();

  it("should return '525.13' as its build", () => {
    expect(useragent.build()).toEqualRuby("525.13");
  });

  it("should return '0.0.2' as its version", () => {
    expect(useragent.version()).toEqualRuby("0.0.2");
  });

  it("should return '525.13' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("525.13");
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

describe("UserAgent: Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/29.0.1547.62 Safari/537.36", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/29.0.1547.62 Safari/537.36",
    ) as Agent;
  });

  sharedChromeBrowser();

  it("should return '537.36' as its build", () => {
    expect(useragent.build()).toEqualRuby("537.36");
  });

  it("should return '29.0.1547.62' as its version", () => {
    expect(useragent.version()).toEqualRuby("29.0.1547.62");
  });

  it("should return '537.36' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("537.36");
  });

  it("should return 'X11' as its platform", () => {
    expect(useragent.platform()).toEqual("X11");
  });

  it("should return 'Linux x86_64' as its os", () => {
    expect(useragent.os()).toEqual("Linux x86_64");
  });
});
