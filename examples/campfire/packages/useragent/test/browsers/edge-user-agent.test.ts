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

function sharedEdgeBrowser(): void {
  it("should return 'Edge' as its browser", () => {
    expect(useragent.browser()).toEqual("Edge");
  });

  it("should return 'Windows' as its platform", () => {
    expect(useragent.platform()).toEqual("Windows");
  });
}

describe("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/42.0.2311.135 Safari/537.36 Edge/12.10240", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/42.0.2311.135 Safari/537.36 Edge/12.10240",
    ) as Agent;
  });

  sharedEdgeBrowser();

  it("should return '12.10240' as its version", () => {
    expect(useragent.version()).toEqualRuby("12.10240");
  });

  it("should return 'Windows 10' as its os", () => {
    expect(useragent.os()).toEqual("Windows 10");
  });
});

describe("Mozilla/5.0 SHC; SHC-Unit-04973; SHC-HTS; SHC-KIOSK; SHC-MAC-0000 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/46.0.2486.0 Safari/537.36 Edge/13.10586", () => {
  beforeEach(() => {
    useragent = UserAgent.parse(
      "Mozilla/5.0 SHC; SHC-Unit-04973; SHC-HTS; SHC-KIOSK; SHC-MAC-0000 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/46.0.2486.0 Safari/537.36 Edge/13.10586",
    ) as Agent;
  });

  sharedEdgeBrowser();

  it("should return '13.10586' as its version", () => {
    expect(useragent.version()).toEqualRuby("13.10586");
  });

  it("should return 'Windows 10' as its os", () => {
    expect(useragent.os()).toEqual("Windows 10");
  });
});
