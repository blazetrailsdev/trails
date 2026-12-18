import type {} from "@blazetrails/vitest-matchers";
import { Hashie } from "@blazetrails/hashie/logger";
import type { Logger } from "@blazetrails/ruby-compat/logger";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeyStore } from "../lib/key-store.js";

describe("OmniAuth::KeyStore", () => {
  let originalLogger: Logger;
  let logger: { warn: ReturnType<typeof vi.fn>; info: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    originalLogger = Hashie.logger;
    logger = { warn: vi.fn(), info: vi.fn() };
    Hashie.logger = logger as unknown as Logger;
  });
  afterEach(() => {
    Hashie.logger = originalLogger;
  });

  it("does not warn when a key overrides a Mash method", () => {
    expect(new KeyStore({ count: 1234 }).get("count")).toBe(1234);
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });

  it("does not warn after override_logging is called again", () => {
    KeyStore.overrideLogging();
    new KeyStore({ zip: "12345" });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("disables warnings on a subclass that re-enabled them", () => {
    const subclass = class extends KeyStore {};
    (subclass as unknown as { _disableWarnings: boolean })._disableWarnings = false;

    new subclass({ count: 1 });
    subclass.overrideLogging();
    new subclass({ zip: "12345" });

    expect(logger.warn).toHaveBeenCalledTimes(1);
  });
});
