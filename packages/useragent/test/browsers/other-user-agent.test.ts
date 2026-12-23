import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { UserAgent } from "../../lib/user-agent.js";
import type { Base } from "../../lib/browsers/base.js";

type Agent = Base;

let useragent: Agent;

describe("UserAgent: nil", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(null);
  });

  it("should return 'Mozilla' as its browser", () => {
    expect(useragent.browser()).toEqual("Mozilla");
  });

  it("should return '4.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("4.0");
  });

  it("should return nil as its platform", () => {
    expect(useragent.platform()).toEqual(null);
  });

  it("should return nil as its os", () => {
    expect(useragent.os()).toEqual(null);
  });

  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
  it("expect(@useragent).not_to be_bot", () => {
    expect(useragent.isBot()).not.toBe(true);
  });
});

describe("UserAgent: ''", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("");
  });

  it("should return 'Mozilla' as its browser", () => {
    expect(useragent.browser()).toEqual("Mozilla");
  });

  it("should return '4.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("4.0");
  });

  it("should return nil as its platform", () => {
    expect(useragent.platform()).toEqual(null);
  });

  it("should return nil as its os", () => {
    expect(useragent.os()).toEqual(null);
  });

  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
  it("expect(@useragent).not_to be_bot", () => {
    expect(useragent.isBot()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/4.0 (compatible)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Mozilla/4.0 (compatible)");
  });

  it("should return 'Mozilla' as its browser", () => {
    expect(useragent.browser()).toEqual("Mozilla");
  });

  it("should return '4.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("4.0");
  });

  it("should return nil as its platform", () => {
    expect(useragent.platform()).toEqual(null);
  });

  it("should return nil as its os", () => {
    expect(useragent.os()).toEqual(null);
  });

  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
  it("expect(@useragent).not_to be_bot", () => {
    expect(useragent.isBot()).not.toBe(true);
  });
});

describe("UserAgent: 'Mozilla/5.0'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Mozilla/5.0");
  });

  it("should return 'Mozilla' as its browser", () => {
    expect(useragent.browser()).toEqual("Mozilla");
  });

  it("should return '5.0' as its version", () => {
    expect(useragent.version()).toEqualRuby("5.0");
  });

  it("should return nil as its platform", () => {
    expect(useragent.platform()).toEqual(null);
  });

  it("should return nil as its os", () => {
    expect(useragent.os()).toEqual(null);
  });

  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
  it("expect(@useragent).not_to be_bot", () => {
    expect(useragent.isBot()).not.toBe(true);
  });
});

describe("UserAgent: 'amaya/9.51 libwww/5.4.0'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("amaya/9.51 libwww/5.4.0");
  });

  it("should return 'amaya' as its browser", () => {
    expect(useragent.browser()).toEqual("amaya");
  });

  it("should return '9.51' as its version", () => {
    expect(useragent.version()).toEqualRuby("9.51");
  });

  it("should return '5.4.0' as its libwww version", () => {
    expect((useragent as unknown as { libwww: UserAgent }).libwww.version).toEqualRuby("5.4.0");
  });
});

describe("UserAgent: 'Rails Testing'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Rails Testing");
  });

  it("should return 'Rails' as its browser", () => {
    expect(useragent.browser()).toEqual("Rails");
  });

  it("expect(@useragent.version).to be_nil", () => {
    expect(useragent.version()).toBeNil();
  });
  it("expect(@useragent.platform).to be_nil", () => {
    expect(useragent.platform()).toBeNull();
  });
  it("expect(@useragent.os).to be_nil", () => {
    expect(useragent.os()).toBeNull();
  });
  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: 'Python-urllib/2.7'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("Python-urllib/2.7");
  });

  it("should return 'Python-urllib' as its browser", () => {
    expect(useragent.browser()).toEqual("Python-urllib");
  });

  it("should return '2.7' as its version", () => {
    expect(useragent.version()).toEqualRuby("2.7");
  });

  it("expect(@useragent.platform).to be_nil", () => {
    expect(useragent.platform()).toBeNull();
  });
  it("expect(@useragent.os).to be_nil", () => {
    expect(useragent.os()).toBeNull();
  });
  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: 'check_http/v1.4.15 (nagios-plugins 1.4.15)'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("check_http/v1.4.15 (nagios-plugins 1.4.15)");
  });

  it("should return 'check_http' as its browser", () => {
    expect(useragent.browser()).toEqual("check_http");
  });

  it("should return 'v1.4.15' as its version", () => {
    expect(useragent.version()).toEqualRuby("v1.4.15");
  });

  it("expect(@useragent.platform).to be_nil", () => {
    expect(useragent.platform()).toBeNull();
  });
  it("expect(@useragent.os).to be_nil", () => {
    expect(useragent.os()).toBeNull();
  });
  it("expect(@useragent).not_to be_mobile", () => {
    expect(useragent.isMobile()).not.toBe(true);
  });
});

describe("UserAgent: '/WebTest.pm'", () => {
  beforeEach(() => {
    useragent = UserAgent.parse("/WebTest.pm");
  });

  it("should return nil as its browser", () => {
    expect(useragent.browser()).toEqual(null);
  });
});
