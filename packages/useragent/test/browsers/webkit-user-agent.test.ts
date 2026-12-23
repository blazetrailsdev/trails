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

function sharedSafariBrowser(): void {
  it("should return 'Safari' as its browser", () => {
    expect(useragent.browser()).toEqual("Safari");
  });

  it("should return :strong as its security", () => {
    expect(useragent.security()).toBe("strong");
  });
}

describe("UserAgent: Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_3; en-us) AppleWebKit/533.16 (KHTML, like Gecko) Version/5.0 Safari/533.16", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_3; en-us) AppleWebKit/533.16 (KHTML, like Gecko) Version/5.0 Safari/533.16",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '533.16' as its build", () => {
    expect(useragent.build()).toEqualRuby("533.16");
  });

  it("should return '5.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("5.0");
  });

  it("should return '533.16' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("533.16");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X 10.6.3' as its os", () => {
    expect(useragent.os()).toEqual("OS X 10.6.3");
  });

  it("should return 'en-us' as its localization", () => {
    expect(useragent.localization()).toEqual("en-us");
  });

  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us) AppleWebKit/526.9 (KHTML, like Gecko) Version/4.0dp1 Safari/526.8'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us) AppleWebKit/526.9 (KHTML, like Gecko) Version/4.0dp1 Safari/526.8",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '526.8' as its build", () => {
    expect(useragent.build()).toEqualRuby("526.9");
  });

  it("should return '4.0dp1' as its version", () => {
    expect(useragent.version()).toEqualRuby("4.0dp1");
  });

  it("should return '526.9' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("526.9");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X 10.5.3' as its os", () => {
    expect(useragent.os()).toEqual("OS X 10.5.3");
  });

  it("should return 'en-us' as its localization", () => {
    expect(useragent.localization()).toEqual("en-us");
  });

  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (Windows; U; Windows NT 5.1; en) AppleWebKit/526.9 (KHTML, like Gecko) Version/4.0dp1 Safari/526.8'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows; U; Windows NT 5.1; en) AppleWebKit/526.9 (KHTML, like Gecko) Version/4.0dp1 Safari/526.8",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '526.8' as its build", () => {
    expect(useragent.build()).toEqualRuby("526.9");
  });

  it("should return '4.0dp1' as its version", () => {
    expect(useragent.version()).toEqualRuby("4.0dp1");
  });

  it("should return '526.9' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("526.9");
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

  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us) AppleWebKit/525.18 (KHTML, like Gecko) Version/3.1.1 Safari/525.18'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us) AppleWebKit/525.18 (KHTML, like Gecko) Version/3.1.1 Safari/525.18",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '525.18' as its build", () => {
    expect(useragent.build()).toEqualRuby("525.18");
  });

  it("should return '3.1.1' as its version", () => {
    expect(useragent.version()).toEqualRuby("3.1.1");
  });

  it("should return '525.18' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("525.18");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X 10.5.3' as its os", () => {
    expect(useragent.os()).toEqual("OS X 10.5.3");
  });

  it("should return 'en-us' as its localization", () => {
    expect(useragent.localization()).toEqual("en-us");
  });

  it("should be == 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us) AppleWebKit/525.18 (KHTML, like Gecko) Version/3.1.1 Safari/525.18'", () => {
    expect(useragent).toEqualRuby(useragent);
  });

  it("should not be == 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en) AppleWebKit/419 (KHTML, like Gecko) Safari/419.3'", () => {
    expect(useragent).not.toEqualRuby(
      UserAgent.parse(
        "Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en) AppleWebKit/419 (KHTML, like Gecko) Safari/419.3",
      ),
    );
  });

  it("should be > 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en) AppleWebKit/419 (KHTML, like Gecko) Safari/419.3'", () => {
    expect(useragent).toBeComparedTo(
      ">",
      UserAgent.parse(
        "Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en) AppleWebKit/419 (KHTML, like Gecko) Safari/419.3",
      ),
    );
  });

  it("should not be > 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us) AppleWebKit/526.9 (KHTML, like Gecko) Version/4.0dp1 Safari/526.8'", () => {
    expect(useragent).not.toBeComparedTo(
      ">",
      UserAgent.parse(
        "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us) AppleWebKit/526.9 (KHTML, like Gecko) Version/4.0dp1 Safari/526.8",
      ),
    );
  });

  it("should be < 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us) AppleWebKit/526.9 (KHTML, like Gecko) Version/4.0dp1 Safari/526.8'", () => {
    expect(useragent).toBeComparedTo(
      "<",
      UserAgent.parse(
        "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us) AppleWebKit/526.9 (KHTML, like Gecko) Version/4.0dp1 Safari/526.8",
      ),
    );
  });

  it("should not be < 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us) AppleWebKit/525.18 (KHTML, like Gecko) Version/3.1.1 Safari/525.18'", () => {
    expect(useragent).not.toBeComparedTo("<", useragent);
  });

  it("should be >= 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en) AppleWebKit/419 (KHTML, like Gecko) Safari/419.3'", () => {
    expect(useragent).toBeComparedTo(
      ">=",
      UserAgent.parse(
        "Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en) AppleWebKit/419 (KHTML, like Gecko) Safari/419.3",
      ),
    );
  });

  it("should not be >= 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us) AppleWebKit/526.9 (KHTML, like Gecko) Version/4.0dp1 Safari/526.8'", () => {
    expect(useragent).not.toBeComparedTo(
      ">=",
      UserAgent.parse(
        "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us) AppleWebKit/526.9 (KHTML, like Gecko) Version/4.0dp1 Safari/526.8",
      ),
    );
  });

  it("should be <= 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us) AppleWebKit/525.18 (KHTML, like Gecko) Version/3.1.1 Safari/525.18'", () => {
    expect(useragent).toBeComparedTo("<=", useragent);
  });

  it("should not be <= 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en) AppleWebKit/419 (KHTML, like Gecko) Safari/419.3'", () => {
    expect(useragent).not.toBeComparedTo(
      "<=",
      UserAgent.parse(
        "Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en) AppleWebKit/419 (KHTML, like Gecko) Safari/419.3",
      ),
    );
  });
});

describe("UserAgent: 'Mozilla/5.0 (Windows; U; Windows NT 5.1; en) AppleWebKit/525.18 (KHTML, like Gecko) Version/3.1.1 Safari/525.18'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows; U; Windows NT 5.1; en) AppleWebKit/525.18 (KHTML, like Gecko) Version/3.1.1 Safari/525.18",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '525.18' as its build", () => {
    expect(useragent.build()).toEqualRuby("525.18");
  });

  it("should return '3.1.1' as its version", () => {
    expect(useragent.version()).toEqualRuby("3.1.1");
  });

  it("should return '525.18' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("525.18");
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

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en) AppleWebKit/419 (KHTML, like Gecko) Safari/419.3'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en) AppleWebKit/419 (KHTML, like Gecko) Safari/419.3",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '419.3' as its build", () => {
    expect(useragent.build()).toEqualRuby("419");
  });

  it("should return '2.0.4' as its version", () => {
    expect(useragent.version()).toEqualRuby("2.0.4");
  });

  it("should return '419' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("419");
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

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; PPC Mac OS X; en-us) AppleWebKit/412.6 (KHTML, like Gecko) Safari/412.2'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; PPC Mac OS X; en-us) AppleWebKit/412.6 (KHTML, like Gecko) Safari/412.2",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '412.2' as its build", () => {
    expect(useragent.build()).toEqualRuby("412.6");
  });

  it("should return '2.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("2.0");
  });

  it("should return '412.6' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("412.6");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X' as its os", () => {
    expect(useragent.os()).toEqual("OS X");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("en-us");
  });
});

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; PPC Mac OS X; en) AppleWebKit/412.6.2 (KHTML, like Gecko) Safari/412.2.2'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; PPC Mac OS X; en) AppleWebKit/412.6.2 (KHTML, like Gecko) Safari/412.2.2",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '412.2.2' as its build", () => {
    expect(useragent.build()).toEqualRuby("412.6.2");
  });

  it("should return '2.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("2.0");
  });

  it("should return '412.6.2' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("412.6.2");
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

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; PPC Mac OS X; en) AppleWebKit/312.8 (KHTML, like Gecko) Safari/312.6'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; PPC Mac OS X; en) AppleWebKit/312.8 (KHTML, like Gecko) Safari/312.6",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '312.6' as its build", () => {
    expect(useragent.build()).toEqualRuby("312.8");
  });

  it("should return '1.3.2' as its version", () => {
    expect(useragent.version()).toEqualRuby("1.3.2");
  });

  it("should return '312.8' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("312.8");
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

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; PPC Mac OS X; fr-ch) AppleWebKit/312.1.1 (KHTML, like Gecko) Safari/312'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; PPC Mac OS X; fr-ch) AppleWebKit/312.1.1 (KHTML, like Gecko) Safari/312",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '312' as its build", () => {
    expect(useragent.build()).toEqualRuby("312.1.1");
  });

  it("should return '1.3' as its version", () => {
    expect(useragent.version()).toEqualRuby("1.3");
  });

  it("should return '312.1.1' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("312.1.1");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X' as its os", () => {
    expect(useragent.os()).toEqual("OS X");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("fr-ch");
  });
});

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; PPC Mac OS X; es-es) AppleWebKit/312.5.2 (KHTML, like Gecko) Safari/312.3.3'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; PPC Mac OS X; es-es) AppleWebKit/312.5.2 (KHTML, like Gecko) Safari/312.3.3",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '312.3.3' as its build", () => {
    expect(useragent.build()).toEqualRuby("312.5.2");
  });

  it("should return '1.3.1' as its version", () => {
    expect(useragent.version()).toEqualRuby("1.3.1");
  });

  it("should return '312.5.2' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("312.5.2");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X' as its os", () => {
    expect(useragent.os()).toEqual("OS X");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("es-es");
  });
});

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; PPC Mac OS X; fr) AppleWebKit/312.5.1 (KHTML, like Gecko) Safari/312.3.1'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; PPC Mac OS X; fr) AppleWebKit/312.5.1 (KHTML, like Gecko) Safari/312.3.1",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '312.3.1' as its build", () => {
    expect(useragent.build()).toEqualRuby("312.5.1");
  });

  it("should return '1.3.1' as its version", () => {
    expect(useragent.version()).toEqualRuby("1.3.1");
  });

  it("should return '312.5.1' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("312.5.1");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X' as its os", () => {
    expect(useragent.os()).toEqual("OS X");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("fr");
  });
});

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; PPC Mac OS X; en-us) AppleWebKit/312.5 (KHTML, like Gecko) Safari/312.3'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; PPC Mac OS X; en-us) AppleWebKit/312.5 (KHTML, like Gecko) Safari/312.3",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '312.3' as its build", () => {
    expect(useragent.build()).toEqualRuby("312.5");
  });

  it("should return '1.3.1' as its version", () => {
    expect(useragent.version()).toEqualRuby("1.3.1");
  });

  it("should return '312.5' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("312.5");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X' as its os", () => {
    expect(useragent.os()).toEqual("OS X");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("en-us");
  });
});

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; PPC Mac OS X; en-us) AppleWebKit/124 (KHTML, like Gecko) Safari/125'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; PPC Mac OS X; en-us) AppleWebKit/124 (KHTML, like Gecko) Safari/125",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '125' as its build", () => {
    expect(useragent.build()).toEqualRuby("124");
  });

  it("should return '1.2' as its version", () => {
    expect(useragent.version()).toEqualRuby("1.2");
  });

  it("should return '124' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("124");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X' as its os", () => {
    expect(useragent.os()).toEqual("OS X");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("en-us");
  });
});

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; PPC Mac OS X; en) AppleWebKit/125.5.7 (KHTML, like Gecko) Safari/125.12'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; PPC Mac OS X; en) AppleWebKit/125.5.7 (KHTML, like Gecko) Safari/125.12",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '125.12' as its build", () => {
    expect(useragent.build()).toEqualRuby("125.5.7");
  });

  it("should return '1.2.4' as its version", () => {
    expect(useragent.version()).toEqualRuby("1.2.4");
  });

  it("should return '125.5.7' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("125.5.7");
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

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; PPC Mac OS X; fr-fr) AppleWebKit/85.7 (KHTML, like Gecko) Safari/85.5'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; PPC Mac OS X; fr-fr) AppleWebKit/85.7 (KHTML, like Gecko) Safari/85.5",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '85.5' as its build", () => {
    expect(useragent.build()).toEqualRuby("85.7");
  });

  it("should return '1.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("1.0");
  });

  it("should return '85.7' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("85.7");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X' as its os", () => {
    expect(useragent.os()).toEqual("OS X");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("fr-fr");
  });
});

describe("UserAgent: 'Mozilla/5.0 (iPhone; U; CPU like Mac OS X; en) AppleWebKit/420.1 (KHTML, like Gecko) Version/3.0 Mobile/4A102 Safari/419'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (iPhone; U; CPU like Mac OS X; en) AppleWebKit/420.1 (KHTML, like Gecko) Version/3.0 Mobile/4A102 Safari/419",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '419' as its build", () => {
    expect(useragent.build()).toEqualRuby("420.1");
  });

  it("should return '3.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("3.0");
  });

  it("should return '420.1' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("420.1");
  });

  it("should return 'iPhone' as its platform", () => {
    expect(useragent.platform()).toEqual("iPhone");
  });

  it("should return 'CPU like Mac OS X' as its os", () => {
    expect(useragent.os()).toEqual("CPU like Mac OS X");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("en");
  });

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (iPod; U; CPU like Mac OS X; en) AppleWebKit/420.1 (KHTML, like Gecko) Version/3.0 Mobile/4A102 Safari/419'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (iPod; U; CPU like Mac OS X; en) AppleWebKit/420.1 (KHTML, like Gecko) Version/3.0 Mobile/4A102 Safari/419",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '419' as its build", () => {
    expect(useragent.build()).toEqualRuby("420.1");
  });

  it("should return '3.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("3.0");
  });

  it("should return '420.1' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("420.1");
  });

  it("should return 'iPod' as its platform", () => {
    expect(useragent.platform()).toEqual("iPod");
  });

  it("should return 'CPU like Mac OS X' as its os", () => {
    expect(useragent.os()).toEqual("CPU like Mac OS X");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("en");
  });

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});

describe("UserAgent: Mozilla/5.0 (iPad; U; CPU OS 3_2 like Mac OS X; en-us) AppleWebKit/531.21.10 (KHTML, like Gecko) Version/4.0.4 Mobile/7B367 Safari/531.21.10", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (iPad; U; CPU OS 3_2 like Mac OS X; en-us) AppleWebKit/531.21.10 (KHTML, like Gecko) Version/4.0.4 Mobile/7B367 Safari/531.21.10",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '531.21.10' as its build", () => {
    expect(useragent.build()).toEqualRuby("531.21.10");
  });

  it("should return '4.0.4' as its version", () => {
    expect(useragent.version()).toEqualRuby("4.0.4");
  });

  it("should return '531.21.10' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("531.21.10");
  });

  it("should return 'iPad' as its platform", () => {
    expect(useragent.platform()).toEqual("iPad");
  });

  it("should return 'iOS 3.2' as its os", () => {
    expect(useragent.os()).toEqual("iOS 3.2");
  });

  it("should return 'en-us' as its localization", () => {
    expect(useragent.localization()).toEqual("en-us");
  });

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (iPhone; U; CPU iPhone OS 3_1_3 like Mac OS X; en-us) AppleWebKit/528.18 (KHTML, like Gecko) Version/4.0 Mobile/7E18 Safari/528.16'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (iPhone; U; CPU iPhone OS 3_1_3 like Mac OS X; en-us) AppleWebKit/528.18 (KHTML, like Gecko) Version/4.0 Mobile/7E18 Safari/528.16",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '528.18' as its build", () => {
    expect(useragent.build()).toEqualRuby("528.18");
  });

  it("should return '4.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("4.0");
  });

  it("should return '528.18' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("528.18");
  });

  it("should return 'iPhone' as its platform", () => {
    expect(useragent.platform()).toEqual("iPhone");
  });

  it("should return 'iOS 3.1.3' as its os", () => {
    expect(useragent.os()).toEqual("iOS 3.1.3");
  });

  it("should return 'en-us' as its localization", () => {
    expect(useragent.localization()).toEqual("en-us");
  });
});

describe("UserAgent: 'Mozilla/5.0 (iPod; U; CPU iPhone OS 3_1_3 like Mac OS X; en-us) AppleWebKit/528.18 (KHTML, like Gecko) Version/4.0 Mobile/7E18 Safari/528.16'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (iPod; U; CPU iPhone OS 3_1_3 like Mac OS X; en-us) AppleWebKit/528.18 (KHTML, like Gecko) Version/4.0 Mobile/7E18 Safari/528.16",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '528.18' as its build", () => {
    expect(useragent.build()).toEqualRuby("528.18");
  });

  it("should return '4.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("4.0");
  });

  it("should return '528.18' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("528.18");
  });

  it("should return 'iPod' as its platform", () => {
    expect(useragent.platform()).toEqual("iPod");
  });

  it("should return 'iOS 3.1.3' as its os", () => {
    expect(useragent.os()).toEqual("iOS 3.1.3");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("en-us");
  });

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_5; en-us) AppleWebKit/533.19.4 (KHTML, like Gecko) Version/5.0.3 Safari/533.19.4'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_5; en-us) AppleWebKit/533.19.4 (KHTML, like Gecko) Version/5.0.3 Safari/533.19.4",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '533.19.4' as its build", () => {
    expect(useragent.build()).toEqualRuby("533.19.4");
  });

  it("should return '5.0.3' as its version", () => {
    expect(useragent.version()).toEqualRuby("5.0.3");
  });

  it("should return '533.19.4' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("533.19.4");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X 10.6.5' as its os", () => {
    expect(useragent.os()).toEqual("OS X 10.6.5");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("en-us");
  });

  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (iPhone; U; CPU iPhone OS 4_1 like Mac OS X; en-us) AppleWebKit/532.9 (KHTML, like Gecko) Version/4.0.5 Mobile/8B117 Safari/6531.22.7'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (iPhone; U; CPU iPhone OS 4_1 like Mac OS X; en-us) AppleWebKit/532.9 (KHTML, like Gecko) Version/4.0.5 Mobile/8B117 Safari/6531.22.7",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '532.9' as its build", () => {
    expect(useragent.build()).toEqualRuby("532.9");
  });

  it("should return '4.0.5' as its version", () => {
    expect(useragent.version()).toEqualRuby("4.0.5");
  });

  it("should return '532.9' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("532.9");
  });

  it("should return 'iPhone' as its platform", () => {
    expect(useragent.platform()).toEqual("iPhone");
  });

  it("should return 'iOS 4.1'", () => {
    expect(useragent.os()).toEqual("iOS 4.1");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("en-us");
  });

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (iPhone; U; CPU iPhone OS 4_0_1 like Mac OS X; en-us) AppleWebKit/532.9 (KHTML, like Gecko) Mobile/8A306'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (iPhone; U; CPU iPhone OS 4_0_1 like Mac OS X; en-us) AppleWebKit/532.9 (KHTML, like Gecko) Mobile/8A306",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '532.9' as its build", () => {
    expect(useragent.build()).toEqualRuby("532.9");
  });

  it("should return '4.0.1' as its version", () => {
    expect(useragent.version()).toEqualRuby("4.0.1");
  });

  it("should return '532.9' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("532.9");
  });

  it("should return 'iPhone' as its platform", () => {
    expect(useragent.platform()).toEqual("iPhone");
  });

  it("should return 'iOS 4.0.1'", () => {
    expect(useragent.os()).toEqual("iOS 4.0.1");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("en-us");
  });

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (iPhone Simulator; U; CPU iPhone OS 4_0_1 like Mac OS X; en-us) AppleWebKit/532.9 (KHTML, like Gecko) Version/4.0.5 Mobile/8A306 Safari/6531.22.7'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (iPhone Simulator; U; CPU iPhone OS 4_0_1 like Mac OS X; en-us) AppleWebKit/532.9 (KHTML, like Gecko) Version/4.0.5 Mobile/8A306 Safari/6531.22.7",
    ) as Agent;
  });

  sharedSafariBrowser();

  it("should return '532.9' as its build", () => {
    expect(useragent.build()).toEqualRuby("532.9");
  });

  it("should return '4.0.5' as its version", () => {
    expect(useragent.version()).toEqualRuby("4.0.5");
  });

  it("should return '532.9' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("532.9");
  });

  it("should return 'iPhone' as its platform", () => {
    expect(useragent.platform()).toEqual("iPhone Simulator");
  });

  it("should return 'iOS 4.0.1'", () => {
    expect(useragent.os()).toEqual("iOS 4.0.1");
  });

  it("should return 'en' as its localization", () => {
    expect(useragent.localization()).toEqual("en-us");
  });

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (Linux; U; Android 1.5; de-; HTC Magic Build/PLAT-RC33) AppleWebKit/528.5+ (KHTML, like Gecko) Version/3.1.2 Mobile Safari/525.20.1'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Linux; U; Android 1.5; de-; HTC Magic Build/PLAT-RC33) AppleWebKit/528.5+ (KHTML, like Gecko) Version/3.1.2 Mobile Safari/525.20.1",
    ) as Agent;
  });

  it("should return 'Android' as its browser", () => {
    expect(useragent.browser()).toEqual("Android");
  });

  it("should return '528.5+' as its build", () => {
    expect(useragent.build()).toEqualRuby("528.5+");
  });

  it("should return '3.1.2' as its version", () => {
    expect(useragent.version()).toEqualRuby("3.1.2");
  });

  it("should return '528.5+' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("528.5+");
  });

  it("should return 'Android' as its platform", () => {
    expect(useragent.platform()).toEqual("Android");
  });

  it("should return 'Android 1.5' as its os", () => {
    expect(useragent.os()).toEqual("Android 1.5");
  });

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (BlackBerry; U; BlackBerry 9800; en) AppleWebKit/534.1+ (KHTML, Like Gecko) Version/6.0.0.141 Mobile Safari/534.1+'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (BlackBerry; U; BlackBerry 9800; en) AppleWebKit/534.1+ (KHTML, Like Gecko) Version/6.0.0.141 Mobile Safari/534.1+",
    ) as Agent;
  });

  it("should return 'BlackBerry' as its browser", () => {
    expect(useragent.browser()).toEqual("BlackBerry");
  });

  it("should return '534.1+' as its build", () => {
    expect(useragent.build()).toEqualRuby("534.1+");
  });

  it("should return '6.0.0.141' as its version", () => {
    expect(useragent.version()).toEqualRuby("6.0.0.141");
  });

  it("should return '534.1+' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("534.1+");
  });

  it("should return 'BlackBerry' as its platform", () => {
    expect(useragent.platform()).toEqual("BlackBerry");
  });

  it("should return 'BlackBerry 9800' as its os", () => {
    expect(useragent.os()).toEqual("BlackBerry 9800");
  });

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0 (BB10; Touch) AppleWebKit/537.3+ (KHTML, like Gecko) Version/10.0.9.388 Mobile Safari/537.3+'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (BB10; Touch) AppleWebKit/537.3+ (KHTML, like Gecko) Version/10.0.9.388 Mobile Safari/537.3+",
    ) as Agent;
  });

  it("should return 'BlackBerry' as its browser", () => {
    expect(useragent.browser()).toEqual("BlackBerry");
  });

  it("should return '537.3+' as its build", () => {
    expect(useragent.build()).toEqualRuby("537.3+");
  });

  it("should return '10.0.9.388' as its version", () => {
    expect(useragent.version()).toEqualRuby("10.0.9.388");
  });

  it("should return '537.3+' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("537.3+");
  });

  it("should return 'BlackBerry' as its platform", () => {
    expect(useragent.platform()).toEqual("BlackBerry");
  });

  it("should return 'Touch' as its os", () => {
    expect(useragent.os()).toEqual("Touch");
  });

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});

describe("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_7_2) AppleWebKit/534.51.22 (KHTML, like Gecko) Version/5.1.1 Safari/534.51.22", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_7_2) AppleWebKit/534.51.22 (KHTML, like Gecko) Version/5.1.1 Safari/534.51.22",
    ) as Agent;
  });

  it("should return 'Safari' as its browser", () => {
    expect(useragent.browser()).toEqual("Safari");
  });

  it("should return nil as its security", () => {
    expect(useragent.security()).toBeNull();
  });

  it("should return '534.51.22' as its build", () => {
    expect(useragent.build()).toEqualRuby("534.51.22");
  });

  it("should return '5.1.1' as its version", () => {
    expect(useragent.version()).toEqualRuby("5.1.1");
  });

  it("should return '534.51.22' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("534.51.22");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X 10.7.2' as its os", () => {
    expect(useragent.os()).toEqual("OS X 10.7.2");
  });

  it("should return nil as its localization", () => {
    expect(useragent.localization()).toBeNull();
  });

  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_7_2) AppleWebKit/534.52.7 (KHTML, like Gecko)", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_7_2) AppleWebKit/534.52.7 (KHTML, like Gecko)",
    ) as Agent;
  });

  it("should return 'Safari' as its browser", () => {
    expect(useragent.browser()).toEqual("Safari");
  });

  it("should return '5.1.2' as its version", () => {
    expect(useragent.version()).toEqualRuby("5.1.2");
  });
});

describe("UserAgent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_9_5) AppleWebKit/537.36 (KHTML, like Gecko) Salamander/44.0 Safari/537.36", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_9_5) AppleWebKit/537.36 (KHTML, like Gecko) Salamander/44.0 Safari/537.36",
    ) as Agent;
  });

  it("should return '537.36' as its build", () => {
    expect(useragent.build()).toEqualRuby("537.36");
  });

  it("should return null as its version", () => {
    expect(useragent.version()).toEqualRuby("");
  });

  it("should return '537.36' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("537.36");
  });

  it("should return 'Macintosh' as its platform", () => {
    expect(useragent.platform()).toEqual("Macintosh");
  });

  it("should return 'OS X 10.9.5' as its os", () => {
    expect(useragent.os()).toEqual("OS X 10.9.5");
  });

  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: Mozilla/5.0 (X11; CrOS armv7l 4537.56.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/30.0.1599.38 Safari/537.36", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (X11; CrOS armv7l 4537.56.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/30.0.1599.38 Safari/537.36",
    ) as Agent;
  });

  it("should return '537.36' as its build", () => {
    expect(useragent.build()).toEqualRuby("537.36");
  });

  it("should return '30.0.1599.38' as its version", () => {
    expect(useragent.version()).toEqualRuby("30.0.1599.38");
  });

  it("should return '537.36' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("537.36");
  });

  it("should return 'ChromeOS' as its platform", () => {
    expect(useragent.platform()).toEqual("ChromeOS");
  });

  it("should return 'ChromeOS 4537.56.0' as its os", () => {
    expect(useragent.os()).toEqual("ChromeOS 4537.56.0");
  });

  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: Mozilla/5.0 (X11; CrOS x86_64 4920.71.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/32.0.1700.95 Safari/537.36", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (X11; CrOS x86_64 4920.71.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/32.0.1700.95 Safari/537.36",
    ) as Agent;
  });

  it("should return '537.36' as its build", () => {
    expect(useragent.build()).toEqualRuby("537.36");
  });

  it("should return '32.0.1700.95' as its version", () => {
    expect(useragent.version()).toEqualRuby("32.0.1700.95");
  });

  it("should return '537.36' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("537.36");
  });

  it("should return 'ChromeOS' as its platform", () => {
    expect(useragent.platform()).toEqual("ChromeOS");
  });

  it("should return 'ChromeOS 4920.71.0' as its os", () => {
    expect(useragent.os()).toEqual("ChromeOS 4920.71.0");
  });

  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: Mozilla/5.0 (X11; U; CrOS i686 9.10.0; en-US) AppleWebKit/532.5 (KHTML, like Gecko) Chrome/4.0.253.0 Safari/532.5", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (X11; U; CrOS i686 9.10.0; en-US) AppleWebKit/532.5 (KHTML, like Gecko) Chrome/4.0.253.0 Safari/532.5",
    ) as Agent;
  });

  it("should return '532.5' as its build", () => {
    expect(useragent.build()).toEqualRuby("532.5");
  });

  it("should return '4.0.253.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("4.0.253.0");
  });

  it("should return '532.5' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("532.5");
  });

  it("should return 'ChromeOS' as its platform", () => {
    expect(useragent.platform()).toEqual("ChromeOS");
  });

  it("should return 'ChromeOS 9.10.0' as its os", () => {
    expect(useragent.os()).toEqual("ChromeOS 9.10.0");
  });

  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: Mozilla/5.0 (iPhone; U; fr; CPU iPhone OS 4_2_1 like Mac OS X; fr) AppleWebKit/533.17.9 (KHTML, like Gecko) Version/5.0.2 Mobile/8C148a Safari/6533.18.5", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (iPhone; U; fr; CPU iPhone OS 4_2_1 like Mac OS X; fr) AppleWebKit/533.17.9 (KHTML, like Gecko) Version/5.0.2 Mobile/8C148a Safari/6533.18.5",
    ) as Agent;
  });

  it("should return '533.17.9' as its build", () => {
    expect(useragent.build()).toEqualRuby("533.17.9");
  });

  it("should return '5.0.2' as its version", () => {
    expect(useragent.version()).toEqualRuby("5.0.2");
  });

  it("should return '533.17.9' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("533.17.9");
  });

  it("should return 'iPhone' as its platform", () => {
    expect(useragent.platform()).toEqual("iPhone");
  });

  it("should return 'iOS 4.2.1' as its os", () => {
    expect(useragent.os()).toEqual("iOS 4.2.1");
  });

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});

describe("UserAgent: Mozilla/5.0 (Linux; U; Android 4.0.3; ko-kr; LG-L160L Build/IML74K) AppleWebkit/534.30 (KHTML, like Gecko) Version/4.0 Mobile Safari/534.30", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Linux; U; Android 4.0.3; ko-kr; LG-L160L Build/IML74K) AppleWebkit/534.30 (KHTML, like Gecko) Version/4.0 Mobile Safari/534.30",
    ) as Agent;
  });

  it("should return 'Android' as its browser", () => {
    expect(useragent.browser()).toEqual("Android");
  });

  it("should return :strong as its security", () => {
    expect(useragent.security()).toBe("strong");
  });

  it("should return '534.30' as its build", () => {
    expect(useragent.build()).toEqualRuby("534.30");
  });

  it("should return '4.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("4.0");
  });

  it("should return '534.30' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("534.30");
  });

  it("should return 'Android' as its platform", () => {
    expect(useragent.platform()).toEqual("Android");
  });

  it("should return 'Android 4.0.3' as its os", () => {
    expect(useragent.os()).toEqual("Android 4.0.3");
  });

  it("should return 'ko-kr' as its localization", () => {
    expect(useragent.localization()).toEqual("ko-kr");
  });

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});

describe("UserAgent: HUAWEI_MT7-TL00_TD/5.0 Android/4.4.2 (Linux; U; Android 4.4.2; zh-cn) Release/01.18.2014 Browser/WAP2.0 (AppleWebKit/537.36) Mobile Safari/537.36", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "HUAWEI_MT7-TL00_TD/5.0 Android/4.4.2 (Linux; U; Android 4.4.2; zh-cn) Release/01.18.2014 Browser/WAP2.0 (AppleWebKit/537.36) Mobile Safari/537.36",
    ) as Agent;
  });

  it("should return 'Android' as its browser", () => {
    expect(useragent.browser()).toEqual("Android");
  });

  it("should return :strong as its security", () => {
    expect(useragent.security()).toBe("strong");
  });

  it("should return '537.36' as its build", () => {
    expect(useragent.build()).toEqualRuby("537.36");
  });

  it("should return nil as its version", () => {
    expect(useragent.version()).toBeNil();
  });

  it("should return '537.36' as its webkit version", () => {
    expect(useragent.webkit()!.version).toEqualRuby("537.36");
  });

  it("should return 'Android' as its platform", () => {
    expect(useragent.platform()).toEqual("Android");
  });

  it("should return 'Android 4.4.2' as its os", () => {
    expect(useragent.os()).toEqual("Android 4.4.2");
  });

  it("should return 'zh-cn' as its localization", () => {
    expect(useragent.localization()).toEqual("zh-cn");
  });

  it("expect(@useragent).to be_mobile", () => {
    expect(useragent.isMobile()).toBe(true);
  });
});
