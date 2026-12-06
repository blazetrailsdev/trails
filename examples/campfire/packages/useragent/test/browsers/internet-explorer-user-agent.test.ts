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

function sharedInternetExplorerBrowser(): void {
  it("should return 'Internet Explorer' as its browser", () => {
    expect(useragent.browser()).toEqual("Internet Explorer");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });
}

describe("UserAgent: Mozilla/5.0 (Windows NT 6.1; Trident/7.0; rv:11.0) like Gecko", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.1; Trident/7.0; rv:11.0) like Gecko",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '11.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("11.0");
  });

  it("should return 'Windows 7' as its os", () => {
    expect(useragent.os()).toEqual("Windows 7");
  });

  it("should have a higher version number than IE10", () => {
    expect(
      useragent
        .version()
        .greaterThan(
          UserAgent.parse(
            "Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.2; Trident/6.0)",
          ).version(),
        ),
    ).toBe(true);
  });
});

describe("UserAgent: Mozilla/5.0 (Windows NT 6.3; Trident/7.0; rv:11.0) like Gecko", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.3; Trident/7.0; rv:11.0) like Gecko",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '11.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("11.0");
  });

  it("should return 'Windows 8.1' as its os", () => {
    expect(useragent.os()).toEqual("Windows 8.1");
  });
});

describe("UserAgent: Mozilla/5.0 (Windows NT 6.1; WOW64; Trident/7.0; rv:11.0) like Gecko", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.1; WOW64; Trident/7.0; rv:11.0) like Gecko",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '11.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("11.0");
  });

  it("should return 'Windows 7' as its os", () => {
    expect(useragent.os()).toEqual("Windows 7");
  });
});

describe("UserAgent: Mozilla/5.0 (IE 11.0; Windows NT 6.3; Trident/7.0; .NET4.0E; .NET4.0C; rv:11.0) like Gecko", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (IE 11.0; Windows NT 6.3; Trident/7.0; .NET4.0E; .NET4.0C; rv:11.0) like Gecko",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '11.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("11.0");
  });

  it("should return 'Windows 8.1' as its os", () => {
    expect(useragent.os()).toEqual("Windows 8.1");
  });

  it("should have a higher version number than IE10", () => {
    expect(
      useragent
        .version()
        .greaterThan(
          UserAgent.parse(
            "Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.2; Trident/6.0)",
          ).version(),
        ),
    ).toBe(true);
  });
});

describe("UserAgent: Mozilla/5.0 (Windows NT 6.3; Trident/7.0; rv:11.0) like Gecko", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.3; Trident/7.0; rv:11.0) like Gecko",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '11.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("11.0");
  });

  it("should return 'Windows 8.1' as its os", () => {
    expect(useragent.os()).toEqual("Windows 8.1");
  });

  it("should have a higher version number than IE10", () => {
    expect(
      useragent
        .version()
        .greaterThan(
          UserAgent.parse(
            "Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.2; Trident/6.0)",
          ).version(),
        ),
    ).toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (Windows NT 6.3; WOW64; Trident/7.0; rv:11.0) like Gecko'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.3; WOW64; Trident/7.0; rv:11.0) like Gecko",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '11.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("11.0");
  });

  it("should return 'Windows 8.1' as its os", () => {
    expect(useragent.os()).toEqual("Windows 8.1");
  });

  it("should have a higher version number than IE10", () => {
    expect(
      useragent
        .version()
        .greaterThan(
          UserAgent.parse(
            "Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.2; Trident/6.0)",
          ).version(),
        ),
    ).toBe(true);
  });
});

describe("UserAgent: Mozilla/5.0 (Windows NT 6.1; Trident/8.0; rv:11.0) like Gecko", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 6.1; Trident/8.0; rv:11.0) like Gecko",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '11.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("11.0");
  });

  it("should return '11.0' as its real version", () => {
    expect(useragent.realVersion()).toEqualRuby("11.0");
  });

  it("not to be compatibility view", () => {
    expect(useragent.isCompatibilityView()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.2; Trident/6.0)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.2; Trident/6.0)",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '10.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("10.0");
  });

  it("should return 'Windows 8' as its os", () => {
    expect(useragent.os()).toEqual("Windows 8");
  });

  it("should have a higher version number than IE9", () => {
    expect(
      useragent
        .version()
        .greaterThan(
          UserAgent.parse(
            "Mozilla/4.0 (compatible; MSIE 9.0; Windows NT 6.2; ARM; Trident/6.0; Touch; .NET4.0E; .NET4.0C; Tablet PC 2.0)",
          ).version(),
        ),
    ).toBe(true);
  });

  it("not to be mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.2; ARM; Trident/6.0; Touch; .NET4.0E; .NET4.0C; Tablet PC 2.0)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.2; ARM; Trident/6.0; Touch; .NET4.0E; .NET4.0C; Tablet PC 2.0)",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '7.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("7.0");
  });

  it("should return 'Windows 8' as its os", () => {
    expect(useragent.os()).toEqual("Windows 8");
  });

  it("to be compatibility view", () => {
    expect(useragent.isCompatibilityView()).toBe(true);
  });
  it("not to be mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.2; ARM; Trident/6.0; Touch)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.2; ARM; Trident/6.0; Touch)",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '10.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("10.0");
  });

  it("should return 'Windows 8' as its os", () => {
    expect(useragent.os()).toEqual("Windows 8");
  });

  it("not to be compatibility view", () => {
    expect(useragent.isCompatibilityView()).not.toBe(true);
  });
  it("not to be mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (compatible; MSIE 9.0; Windows NT 6.1; Trident/5.0)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (compatible; MSIE 9.0; Windows NT 6.1; Trident/5.0)",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '9.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("9.0");
  });

  it("should return 'Windows 7' as its os", () => {
    expect(useragent.os()).toEqual("Windows 7");
  });

  it("not to be mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (compatible; MSIE 9.0; Windows NT 6.1; Trident/5.0)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (compatible; MSIE 9.0; Windows NT 6.1; Trident/5.0)",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '9.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("9.0");
  });

  it("should return 'Windows 7' as its os", () => {
    expect(useragent.os()).toEqual("Windows 7");
  });

  it("not to be compatibility view", () => {
    expect(useragent.isCompatibilityView()).not.toBe(true);
  });
  it("not to be mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.1; WOW64; Trident/5.0; SLCC2; .NET CLR 2.0.50727; .NET CLR 3.5.30729; .NET CLR 3.0.30729; Media Center PC 6.0; .NET4.0C)' Compat View", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.1; WOW64; Trident/5.0; SLCC2; .NET CLR 2.0.50727; .NET CLR 3.5.30729; .NET CLR 3.0.30729; Media Center PC 6.0; .NET4.0C)",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '7.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("7.0");
  });

  it("should return 'Windows 7' as its os", () => {
    expect(useragent.os()).toEqual("Windows 7");
  });

  it("to be compatibility view", () => {
    expect(useragent.isCompatibilityView()).toBe(true);
  });
  it("not to be mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.0)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.0)") as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '7.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("7.0");
  });

  it("should return 'Windows Vista' as its os", () => {
    expect(useragent.os()).toEqual("Windows Vista");
  });
});

describe("UserAgent: 'Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1; SV1)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1; SV1)") as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '6.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("6.0");
  });

  it("should return 'Windows XP' as its os", () => {
    expect(useragent.os()).toEqual("Windows XP");
  });

  it("should be == 'Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1; SV1)'", () => {
    expect(useragent).toEqualRuby(useragent);
  });

  it("should not be == 'Mozilla/4.0 (compatible; MSIE 5.5; Windows NT 5.1)'", () => {
    expect(useragent).not.toEqualRuby(
      UserAgent.parse("Mozilla/4.0 (compatible; MSIE 5.5; Windows NT 5.1)"),
    );
  });

  it("should be > 'Mozilla/4.0 (compatible; MSIE 5.5; Windows NT 5.1)'", () => {
    expect(
      useragent.greaterThan(UserAgent.parse("Mozilla/4.0 (compatible; MSIE 5.5; Windows NT 5.1)")),
    ).toBe(true);
  });

  it("should not be < 'Mozilla/4.0 (compatible; MSIE 5.5; Windows NT 5.1)'", () => {
    expect(
      useragent.lessThan(UserAgent.parse("Mozilla/4.0 (compatible; MSIE 5.5; Windows NT 5.1)")),
    ).not.toBe(true);
  });

  it("should be >= 'Mozilla/4.0 (compatible; MSIE 5.5; Windows NT 5.1)'", () => {
    expect(
      useragent.greaterThanOrEqual(
        UserAgent.parse("Mozilla/4.0 (compatible; MSIE 5.5; Windows NT 5.1)"),
      ),
    ).toBe(true);
  });

  it("should not be >= 'Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.0)'", () => {
    expect(
      useragent.greaterThanOrEqual(
        UserAgent.parse("Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.0)"),
      ),
    ).not.toBe(true);
  });

  it("should be <= 'Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.0)'", () => {
    expect(
      useragent.lessThanOrEqual(
        UserAgent.parse("Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.0)"),
      ),
    ).toBe(true);
  });

  it("should not be <= 'Mozilla/4.0 (compatible; MSIE 5.5; Windows NT 5.1)'", () => {
    expect(
      useragent.lessThanOrEqual(
        UserAgent.parse("Mozilla/4.0 (compatible; MSIE 5.5; Windows NT 5.1)"),
      ),
    ).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/4.0 (compatible; MSIE 5.5; Windows NT 5.1)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Mozilla/4.0 (compatible; MSIE 5.5; Windows NT 5.1)") as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '5.5' as its version", () => {
    expect(useragent.version()).toEqualRuby("5.5");
  });

  it("should return 'Windows XP' as its os", () => {
    expect(useragent.os()).toEqual("Windows XP");
  });
});

describe("UserAgent: 'Mozilla/4.0 (compatible; MSIE 7.0; Windows Phone OS 7.0; Trident/3.1; IEMobile/7.0; SAMSUNG; SGH-i917)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/4.0 (compatible; MSIE 7.0; Windows Phone OS 7.0; Trident/3.1; IEMobile/7.0; SAMSUNG; SGH-i917)",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '7.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("7.0");
  });

  it("should return 'Windows Phone OS 7.0' as its os", () => {
    expect(useragent.os()).toEqual("Windows Phone OS 7.0");
  });

  it("to be mobile", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (compatible; MSIE 10.0; Windows Phone 8.0; Trident/6.0; IEMobile/10.0; ARM; Touch; NOKIA; Lumia 625; Vodafone)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (compatible; MSIE 10.0; Windows Phone 8.0; Trident/6.0; IEMobile/10.0; ARM; Touch; NOKIA; Lumia 625; Vodafone)",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return '10.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("10.0");
  });

  it("should return 'Windows Phone 8.0' as its os", () => {
    expect(useragent.os()).toEqual("Windows Phone 8.0");
  });

  it("to be mobile", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});

describe("Mozilla/5.0 (MSIE 8.0; Windows NT 6.0; Trident/7.0; rv:11.0) like Gecko", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (MSIE 8.0; Windows NT 6.0; Trident/7.0; rv:11.0) like Gecko",
    ) as Agent;
  });

  it("should return '8.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("8.0");
  });

  it("should return '11.0' as its real version", () => {
    expect(useragent.realVersion()).toEqualRuby("11.0");
  });

  it("to be compatibility view", () => {
    expect(useragent.isCompatibilityView()).toBe(true);
  });
});

describe("Mozilla/5.0 (compatible; MSIE 9.0; Windows NT 6.1; WOW64; Trident/7.0; SLCC2; .NET CLR 2.0.50727; .NET CLR 3.5.30729; .NET CLR 3.0.30729; Media Center PC 6.0; .NET4.0C; .NET4.0E; BOIE9;ENUS))", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (compatible; MSIE 9.0; Windows NT 6.1; WOW64; Trident/7.0; SLCC2; .NET CLR 2.0.50727; .NET CLR 3.5.30729; .NET CLR 3.0.30729; Media Center PC 6.0; .NET4.0C; .NET4.0E; BOIE9;ENUS))",
    ) as Agent;
  });

  it("should return '9.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("9.0");
  });

  it("should return '11.0' as its real version", () => {
    expect(useragent.realVersion()).toEqualRuby("11.0");
  });

  it("to be compatibility view", () => {
    expect(useragent.isCompatibilityView()).toBe(true);
  });
});

describe("Non-Chrome Frame browsers", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Mozilla/4.0 (compatible; MSIE 5.5; Windows NT 5.1)") as Agent;
  });

  sharedInternetExplorerBrowser();

  it("shouldn't pose as chromeframe", () => {
    expect(useragent.chromeframe()).toBeNull();
  });
});

describe("Chrome Frame installs before version 4.0", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1; SV1; chromeframe)",
    ) as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should return true as chromeframe", () => {
    expect(useragent.chromeframe()).toBeTruthy();
  });

  it("shouldn't have a version", () => {
    expect(useragent.chromeframe()).not.toRespondTo("version");
  });
});

describe("Chrome Frame from version 4.0 on", () => {
  describe("as separate product", () => {
    beforeEach(() => {
      useragent = UserAgent.parse(
        "Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1; SV1) chromeframe/4.0",
      ) as Agent;
    });

    sharedInternetExplorerBrowser();

    it("should return true as chromeframe", () => {
      expect(useragent.chromeframe()).toBeTruthy();
    });

    it("should have a version", () => {
      expect((useragent.chromeframe() as UserAgent).version).toEqualRuby("4.0");
    });
  });

  describe("as versioned comment", () => {
    beforeEach(() => {
      useragent = UserAgent.parse(
        "Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1; SV1; chromeframe/4.0)",
      ) as Agent;
    });

    sharedInternetExplorerBrowser();

    it("should return true as chromeframe", () => {
      expect(useragent.chromeframe()).toBeTruthy();
    });

    it("should have a version", () => {
      expect((useragent.chromeframe() as UserAgent).version).toEqualRuby("4.0");
    });
  });
});

describe("UserAgent: Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 5.1;)", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 5.1;)") as Agent;
  });

  sharedInternetExplorerBrowser();

  it("should not be considered to be in compatibility view", () => {
    expect(useragent.isCompatibilityView()).not.toBe(true);
  });
});
