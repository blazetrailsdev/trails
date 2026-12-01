import type {} from "@blazetrails/vitest-matchers";
import { ArgumentError } from "@blazetrails/ruby-compat";
import { beforeEach, describe, expect, it } from "vitest";
import { UserAgent } from "../lib/user-agent.js";
import { Version } from "../lib/version.js";
import type { Base } from "../lib/browsers/base.js";

import type { Chrome } from "../lib/browsers/chrome.js";
import type { Edge } from "../lib/browsers/edge.js";
import type { Gecko } from "../lib/browsers/gecko.js";
import type { InternetExplorer } from "../lib/browsers/internet-explorer.js";
import type { Opera } from "../lib/browsers/opera.js";
import type { Webkit } from "../lib/browsers/webkit.js";

type Agent = Chrome & Edge & Gecko & InternetExplorer & Opera & Webkit;

let ie_7: Agent;
let ie_6: Agent;
let firefox: Agent;

it("should require a product", () => {
  expect(() => new UserAgent(null)).toThrow(new ArgumentError("expected a value for product"));
});

it("should split comment to an array if a string is passed in", () => {
  const useragent = new UserAgent("Mozilla", "5.0", "Macintosh; U; Intel Mac OS X 10_5_3; en-us");
  expect(useragent.comment).toEqual(["Macintosh", "U", "Intel Mac OS X 10_5_3", "en-us"]);
});

it("should set version to nil if it is blank", () => {
  expect(new UserAgent("Mozilla", "").version.isNil()).toBe(true);
});

it("should only output product when coerced to a string", () => {
  expect(new UserAgent("Mozilla").toStr()).toEqual("Mozilla");
});

it("should output product and version when coerced to a string", () => {
  expect(new UserAgent("Mozilla", "5.0").toStr()).toEqual("Mozilla/5.0");
});

it("should output product, version and comment when coerced to a string", () => {
  const useragent = new UserAgent("Mozilla", "5.0", [
    "Macintosh",
    "U",
    "Intel Mac OS X 10_5_3",
    "en-us",
  ]);
  expect(useragent.toString()).toEqual("Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us)");
});

it("should output product and comment when coerced to a string", () => {
  const useragent = new UserAgent("Mozilla", null, ["Macintosh"]);
  expect(useragent.toString()).toEqual("Mozilla (Macintosh)");
});

it("should be eql if both products are the same", () => {
  expect(new UserAgent("Mozilla").eql(new UserAgent("Mozilla"))).toBe(true);
});

it("should not be eql if both products are the same", () => {
  expect(new UserAgent("Mozilla").eql(new UserAgent("Opera"))).not.toBe(true);
});

it("should be eql if both products and versions are the same", () => {
  expect(new UserAgent("Mozilla", "5.0").eql(new UserAgent("Mozilla", "5.0"))).toBe(true);
});

it("should not be eql if both products and versions are not the same", () => {
  expect(new UserAgent("Mozilla", "5.0").eql(new UserAgent("Mozilla", "4.0"))).not.toBe(true);
});

it("should be eql if both products, versions and comments are the same", () => {
  expect(
    new UserAgent("Mozilla", "5.0", ["Macintosh"]).eql(
      new UserAgent("Mozilla", "5.0", ["Macintosh"]),
    ),
  ).toBe(true);
});

it("should not be eql if both products, versions and comments are not the same", () => {
  expect(
    new UserAgent("Mozilla", "5.0", ["Macintosh"]).eql(
      new UserAgent("Mozilla", "5.0", ["Windows"]),
    ),
  ).not.toBe(true);
});

it("should not be eql if both products, versions and comments are not the same", () => {
  expect(
    new UserAgent("Mozilla", "5.0", ["Macintosh"]).eql(
      new UserAgent("Mozilla", "4.0", ["Macintosh"]),
    ),
  ).not.toBe(true);
});

it("should not be equal? if both products are the same", () => {
  expect(new UserAgent("Mozilla")).not.toBe(new UserAgent("Mozilla"));
});

it("should be == if products are the same", () => {
  expect(new UserAgent("Mozilla")).toEqualRuby(new UserAgent("Mozilla"));
});

it("should be == if products and versions are the same", () => {
  expect(new UserAgent("Mozilla", "5.0")).toEqualRuby(new UserAgent("Mozilla", "5.0"));
});

it("should not be == if products and versions are the different", () => {
  expect(new UserAgent("Mozilla", "5.0")).not.toEqualRuby(new UserAgent("Mozilla", "4.0"));
});

it("should return false if comparing different products", () => {
  expect(new UserAgent("Mozilla").lessThanOrEqual(new UserAgent("Opera"))).not.toBe(true);
});

it("should not be > if products are the same", () => {
  expect(new UserAgent("Mozilla").greaterThan(new UserAgent("Mozilla"))).not.toBe(true);
});

it("should not be < if products are the same", () => {
  expect(new UserAgent("Mozilla").lessThan(new UserAgent("Mozilla"))).not.toBe(true);
});

it("should be >= if products are the same", () => {
  expect(new UserAgent("Mozilla").greaterThanOrEqual(new UserAgent("Mozilla"))).toBe(true);
});

it("should be <= if products are the same", () => {
  expect(new UserAgent("Mozilla").lessThanOrEqual(new UserAgent("Mozilla"))).toBe(true);
});

it("should be > if products are the same and version is greater", () => {
  expect(new UserAgent("Mozilla", "5.0").greaterThan(new UserAgent("Mozilla", "4.0"))).toBe(true);
});

it("should not be > if products are the same and version is less", () => {
  expect(new UserAgent("Mozilla", "4.0").greaterThan(new UserAgent("Mozilla", "5.0"))).not.toBe(
    true,
  );
});

it("should be < if products are the same and version is less", () => {
  expect(new UserAgent("Mozilla", "4.0").lessThan(new UserAgent("Mozilla", "5.0"))).toBe(true);
});

it("should not be < if products are the same and version is greater", () => {
  expect(new UserAgent("Mozilla", "5.0").lessThan(new UserAgent("Mozilla", "4.0"))).not.toBe(true);
});

it("should be >= if products are the same and version is greater", () => {
  expect(new UserAgent("Mozilla", "5.0").greaterThanOrEqual(new UserAgent("Mozilla", "4.0"))).toBe(
    true,
  );
});

it("should not be >= if products are the same and version is less", () => {
  expect(
    new UserAgent("Mozilla", "4.0").greaterThanOrEqual(new UserAgent("Mozilla", "5.0")),
  ).not.toBe(true);
});

it("should be <= if products are the same and version is less", () => {
  expect(new UserAgent("Mozilla", "4.0").lessThanOrEqual(new UserAgent("Mozilla", "5.0"))).toBe(
    true,
  );
});

it("should not be <= if products are the same and version is greater", () => {
  expect(new UserAgent("Mozilla", "5.0").lessThanOrEqual(new UserAgent("Mozilla", "4.0"))).not.toBe(
    true,
  );
});

it("should be >= if products are the same and version is the same", () => {
  expect(new UserAgent("Mozilla", "5.0").greaterThanOrEqual(new UserAgent("Mozilla", "5.0"))).toBe(
    true,
  );
});

it("should be <= if products are the same and version is the same", () => {
  expect(new UserAgent("Mozilla", "5.0").lessThanOrEqual(new UserAgent("Mozilla", "5.0"))).toBe(
    true,
  );
});

describe("::MATCHER", () => {
  it("should not match a blank line", () => {
    expect("").not.toMatch(UserAgent.MATCHER);
  });

  it("should match a single product", () => {
    expect("Mozilla").toMatch(UserAgent.MATCHER);
  });

  it("should match a product and version", () => {
    expect("Mozilla/5.0").toMatch(UserAgent.MATCHER);
  });

  it("should match a product, version, and comment", () => {
    expect("Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us)").toMatch(UserAgent.MATCHER);
  });

  it("should match a product, and comment", () => {
    expect("Mozilla (Macintosh; U; Intel Mac OS X 10_5_3; en-us)").toMatch(UserAgent.MATCHER);
  });
});

describe(".parse", () => {
  const defaultUserAgent = (): Base => UserAgent.parse(UserAgent.DEFAULT_USER_AGENT);

  it("should concatenate user agents when coerced to a string", () => {
    const string = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us) AppleWebKit/525.18 (KHTML, like Gecko) Version/3.1.1 Safari/525.18",
    );
    expect(string.toString()).toEqual(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us) AppleWebKit/525.18 (KHTML, like Gecko) Version/3.1.1 Safari/525.18",
    );
  });

  it("should parse a single product", () => {
    const useragent = new UserAgent("Mozilla");
    expect(UserAgent.parse("Mozilla").application()).toEqualRuby(useragent);
  });

  it("should parse a single product with version", () => {
    const useragent = new UserAgent("Mozilla", "5.0");
    expect(UserAgent.parse("Mozilla/5.0").application()).toEqualRuby(useragent);
  });

  it("should parse a single product with an empty comment", () => {
    const useragent = new UserAgent("Mozilla", "5.0");
    expect(UserAgent.parse("Mozilla/5.0 ()").application()).toEqualRuby(useragent);
  });

  it("should parse a single product, version, and comment", () => {
    const useragent = new UserAgent("Mozilla", "5.0", [
      "Macintosh",
      "U",
      "Intel Mac OS X 10_5_3",
      "en-us",
    ]);
    expect(
      UserAgent.parse("Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us)").application(),
    ).toEqualRuby(useragent);
  });

  it("should parse a single product, version, and comment, with space-padded semicolons", () => {
    const useragent = new UserAgent("Mozilla", "5.0", [
      "Macintosh",
      "U",
      "Intel Mac OS X 10_5_3",
      "en-us",
    ]);
    expect(
      UserAgent.parse("Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3 ; en-us; )").application(),
    ).toEqualRuby(useragent);
  });

  it("should parse a user agent string with gzip(gfe) addition correctly", () => {
    const agent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 5.1; rv:35.0) Gecko/20100101 Firefox/35.0,gzip(gfe)",
    );

    expect(agent.version()!.toString()).toEqual("35.0");
  });

  it("should parse a single product and comment", () => {
    const useragent = new UserAgent("Mozilla", null, ["Macintosh"]);
    expect(UserAgent.parse("Mozilla (Macintosh)").application()).toEqualRuby(useragent);
  });

  it("should parse nil as the default agent", () => {
    expect(UserAgent.parse(null)).toEqualRuby(defaultUserAgent());
  });

  it("should parse an empty string as the default agent", () => {
    expect(UserAgent.parse("")).toEqualRuby(defaultUserAgent());
  });

  it("should parse a blank string as the default agent", () => {
    expect(UserAgent.parse(" ")).toEqualRuby(defaultUserAgent());
  });

  it("should parse a double-quoted user-agent", () => {
    const useragent = new UserAgent("Mozilla", "5.0", ["X11", "Linux x86_64", "rv:9.0"]);
    expect(
      UserAgent.parse(
        '"Mozilla/5.0 (X11; Linux x86_64; rv:9.0) Gecko/20100101 Firefox/8.0"',
      ).application(),
    ).toEqualRuby(useragent);
  });

  it("should parse a user-agent with leading double-quote", () => {
    const useragent = new UserAgent("Mozilla", "5.0", ["X11", "Linux x86_64", "rv:9.0"]);
    expect(
      UserAgent.parse(
        '"Mozilla/5.0 (X11; Linux x86_64; rv:9.0) Gecko/20100101 Firefox/8.0',
      ).application(),
    ).toEqualRuby(useragent);
  });

  it("should parse a single-quoted user-agent", () => {
    const useragent = new UserAgent("Mozilla", "5.0", null);
    expect(UserAgent.parse("'Mozilla/5.0'").application()).toEqualRuby(useragent);
  });

  it("should parse a user-agent with leading single-quote", () => {
    const useragent = new UserAgent("Mozilla", "5.0", null);
    expect(UserAgent.parse("'Mozilla/5.0").application()).toEqualRuby(useragent);
  });
});

describe("#<", () => {
  beforeEach(() => {
    ie_7 = UserAgent.parse("Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.0)") as Agent;
    ie_6 = UserAgent.parse("Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1; SV1)") as Agent;
    firefox = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en-US; rv:1.8.1.14) Gecko/20080404 Firefox/2.0.0.14",
    ) as Agent;
  });

  it("should not be < if user agent does not have a browser", () => {
    expect(ie_7.lessThan("Mozilla")).not.toBe(true);
  });

  it("should not be < if user agent does not have the same browser", () => {
    expect(ie_7.lessThan(firefox)).not.toBe(true);
  });

  it("should be < if version is less than its version", () => {
    expect(ie_6.lessThan(ie_7)).toBe(true);
  });

  it("should not be < if version is the same as its version", () => {
    expect(ie_6.lessThan(ie_6)).not.toBe(true);
  });

  it("should not be < if version is greater than its version", () => {
    expect(ie_7.lessThan(ie_6)).not.toBe(true);
  });
});

describe("#<=", () => {
  beforeEach(() => {
    ie_7 = UserAgent.parse("Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.0)") as Agent;
    ie_6 = UserAgent.parse("Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1; SV1)") as Agent;
    firefox = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en-US; rv:1.8.1.14) Gecko/20080404 Firefox/2.0.0.14",
    ) as Agent;
  });

  it("should not be <= if user agent does not have a browser", () => {
    expect(ie_7.lessThanOrEqual("Mozilla")).not.toBe(true);
  });

  it("should not be <= if user agent does not have the same browser", () => {
    expect(ie_7.lessThanOrEqual(firefox)).not.toBe(true);
  });

  it("should be <= if version is less than its version", () => {
    expect(ie_6.lessThanOrEqual(ie_7)).toBe(true);
  });

  it("should be <= if version is the same as its version", () => {
    expect(ie_6.lessThanOrEqual(ie_6)).toBe(true);
  });

  it("should not be <= if version is greater than its version", () => {
    expect(ie_7.lessThanOrEqual(ie_6)).not.toBe(true);
  });
});

describe("#==", () => {
  beforeEach(() => {
    ie_7 = UserAgent.parse("Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.0)") as Agent;
    ie_6 = UserAgent.parse("Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1; SV1)") as Agent;
    firefox = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en-US; rv:1.8.1.14) Gecko/20080404 Firefox/2.0.0.14",
    ) as Agent;
  });

  it("should not be == if user agent does not have a browser", () => {
    expect(ie_7).not.toEqual("Mozilla");
  });

  it("should not be == if user agent does not have the same browser", () => {
    expect(ie_7).not.toEqual(firefox);
  });

  it("should not be == if version is less than its version", () => {
    expect(ie_6).not.toEqual(ie_7);
  });

  it("should be == if version is the same as its version", () => {
    expect(ie_6).toEqual(ie_6);
  });

  it("should not be == if version is greater than its version", () => {
    expect(ie_7).not.toEqual(ie_6);
  });
});

describe("#>", () => {
  beforeEach(() => {
    ie_7 = UserAgent.parse("Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.0)") as Agent;
    ie_6 = UserAgent.parse("Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1; SV1)") as Agent;
    firefox = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en-US; rv:1.8.1.14) Gecko/20080404 Firefox/2.0.0.14",
    ) as Agent;
  });

  it("should not be > if user agent does not have a browser", () => {
    expect(ie_7.greaterThan("Mozilla")).not.toBe(true);
  });

  it("should not be > if user agent does not have the same browser", () => {
    expect(ie_7.greaterThan(firefox)).not.toBe(true);
  });

  it("should not be > if version is less than its version", () => {
    expect(ie_6.greaterThan(ie_7)).not.toBe(true);
  });

  it("should not be > if version is the same as its version", () => {
    expect(ie_6.greaterThan(ie_6)).not.toBe(true);
  });

  it("should be > if version is greater than its version", () => {
    expect(ie_7.greaterThan(ie_6)).toBe(true);
  });
});

describe("#>=", () => {
  beforeEach(() => {
    ie_7 = UserAgent.parse("Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.0)") as Agent;
    ie_6 = UserAgent.parse("Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1; SV1)") as Agent;
    firefox = UserAgent.parse(
      "Mozilla/5.0 (Macintosh; U; Intel Mac OS X; en-US; rv:1.8.1.14) Gecko/20080404 Firefox/2.0.0.14",
    ) as Agent;
  });

  it("should not be >= if user agent does not have a browser", () => {
    expect(ie_7.greaterThanOrEqual("Mozilla")).not.toBe(true);
  });

  it("should not be >= if user agent does not have the same browser", () => {
    expect(ie_7.greaterThanOrEqual(firefox)).not.toBe(true);
  });

  it("should not be >= if version is less than its version", () => {
    expect(ie_6.greaterThanOrEqual(ie_7)).not.toBe(true);
  });

  it("should be >= if version is the same as its version", () => {
    expect(ie_6.greaterThanOrEqual(ie_6)).toBe(true);
  });

  it("should be >= if version is greater than its version", () => {
    expect(ie_7.greaterThanOrEqual(ie_6)).toBe(true);
  });
});

it("should be eql if versions are the same", () => {
  expect(new Version("5.0").eql(new Version("5.0"))).toBe(true);
});

it("should not be eql if versions are the different", () => {
  expect(new Version("9.0").eql(new Version("5.0"))).not.toBe(true);
});

it("should be == if versions are the same", () => {
  expect(new Version("5.0")).toEqualRuby(new Version("5.0"));
});

it("should be == if versions are the same string", () => {
  expect(new Version("5.0")).toEqualRuby("5.0");
});

it("should not be == if versions are the different", () => {
  expect(new Version("9.0")).not.toEqualRuby(new Version("5.0"));
});

it("should not be == to nil", () => {
  expect(new Version("9.0")).not.toBeNull();
});

it("should not be == to []", () => {
  expect(new Version("9.0")).not.toEqual([]);
});

it("should be < if version is less", () => {
  expect(new Version("9.0").lessThan(new Version("10.0"))).toBe(true);
});

it("should be < if version is less", () => {
  expect(new Version("4").lessThan(new Version("4.1"))).toBe(true);
});

it("should be < if version is less and a string", () => {
  expect(new Version("9.0").lessThan("10.0")).toBe(true);
});

it("should not be < if version is greater", () => {
  expect(new Version("9.0").greaterThan(new Version("10.0"))).not.toBe(true);
});

it("should be <= if version is less", () => {
  expect(new Version("9.0").lessThanOrEqual(new Version("10.0"))).toBe(true);
});

it("should not be <= if version is greater", () => {
  expect(new Version("9.0").greaterThanOrEqual(new Version("10.0"))).not.toBe(true);
});

it("should be <= if version is same", () => {
  expect(new Version("9.0").lessThanOrEqual(new Version("9.0"))).toBe(true);
});

it("should be > if version is greater", () => {
  expect(new Version("1.0").greaterThan(new Version("0.9"))).toBe(true);
});

it("should be > if version is greater", () => {
  expect(new Version("4.1").greaterThan(new Version("4"))).toBe(true);
});

it("should not be > if version is less", () => {
  expect(new Version("0.0.1").greaterThan(new Version("10.0"))).not.toBe(true);
});

it("should be >= if version is greater", () => {
  expect(new Version("10.0").greaterThanOrEqual(new Version("4.0"))).toBe(true);
});

it("should not be >= if version is less", () => {
  expect(new Version("0.9").greaterThanOrEqual(new Version("1.0"))).not.toBe(true);
});

it("should not be > if version is invalid", () => {
  expect(new Version("x.x").greaterThan(new Version("1.0"))).not.toBe(true);
});

it("should be < if version is invalid", () => {
  expect(new Version("x.x").lessThan(new Version("1.0"))).toBe(true);
});

it("should be > when compared with invalid", () => {
  expect(new Version("1.0").greaterThan(new Version("x.x"))).toBe(true);
});

it("should not be < when compared with invalid", () => {
  expect(new Version("1.0").lessThan(new Version("x.x"))).not.toBe(true);
});

it("should not be > if both versions are invalid", () => {
  expect(new Version("a.a").greaterThan(new Version("b.b"))).not.toBe(true);
});

it("should be < if both versions are invalid", () => {
  expect(new Version("a.a").lessThan(new Version("b.b"))).toBe(true);
});

it("should not be > if version is nil", () => {
  expect(new Version(null).greaterThan(new Version("1.0"))).not.toBe(true);
});

it("should be < if version is nil", () => {
  expect(new Version(null).lessThan(new Version("1.0"))).toBe(true);
});

it("should not be > when compared with nil", () => {
  expect(new Version(null).greaterThan(new Version(null))).not.toBe(true);
});

it("should not be < when compared with nil", () => {
  expect(new Version(null).lessThan(new Version(null))).not.toBe(true);
});

it("should not be > if both versions are nil", () => {
  expect(new Version(null).greaterThan(new Version(null))).not.toBe(true);
});

it("should not be < if both versions are nil", () => {
  expect(new Version(null).lessThan(new Version(null))).not.toBe(true);
});

it("should be > if version is nil", () => {
  expect(new Version("9.0").greaterThan(null)).toBe(true);
});

describe("comparing with structs", () => {
  it("should not be < if products are the same and version is greater", () => {
    expect(
      UserAgent.parse(
        "Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.2; WOW64; Trident/6.0)",
      ).lessThan({ browser: () => "Internet Explorer", version: () => "7.0" }),
    ).not.toBe(true);
  });
});

describe("#to_h", () => {
  function sharedBrowserSerializer(
    userAgentString: string,
    expectedHash: Record<string, unknown>,
  ): void {
    const useragent = (): Base => UserAgent.parse(userAgentString);

    const actual = (): Record<string, unknown> =>
      useragent().toH() as unknown as Record<string, unknown>;

    for (const [key, value] of Object.entries(expectedHash)) {
      it(`should serialize :${key} as '${value}'`, () => {
        expect(actual()[key]).toEqual(value);
      });
    }
  }

  sharedBrowserSerializer("Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_3; en-us)", {
    browser: "Mozilla",
    version: [5, 0],
    platform: "Macintosh",
    os: "OS X 10.5.3",
    mobile: false,
    bot: false,
    comment: ["Macintosh", "U", "Intel Mac OS X 10_5_3", "en-us"],
  });

  sharedBrowserSerializer(
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    {
      browser: "Mozilla",
      version: [5, 0],
      platform: null,
      os: "Googlebot/2.1",
      mobile: false,
      bot: true,
      comment: ["compatible", "Googlebot/2.1", "+http://www.google.com/bot.html"],
    },
  );

  sharedBrowserSerializer(
    "Mozilla/5.0 (iPhone; CPU iPhone OS 6_1_3 like Mac OS X) AppleWebKit/536.26 (KHTML, like Gecko) CriOS/28.0.1500.16 Mobile/10B329 Safari/8536.25",
    {
      browser: "Chrome",
      version: [28, 0, 1500, 16],
      platform: "iPhone",
      os: "iOS 6.1.3",
      mobile: true,
      bot: false,
      comment: ["iPhone", "CPU iPhone OS 6_1_3 like Mac OS X"],
    },
  );
});
