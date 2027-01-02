import type { Logger } from "@blazetrails/ruby-compat/logger";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Listen } from "../../lib/listen.js";

describe("Listen.adapter_warn_behavior (trails)", () => {
  let behavior: string | undefined;
  let logger: Logger;

  beforeEach(() => {
    behavior = env["LISTEN_GEM_ADAPTER_WARN_BEHAVIOR"];
    logger = Listen.logger();
  });

  afterEach(() => {
    setEnv("LISTEN_GEM_ADAPTER_WARN_BEHAVIOR", behavior);
    vi.restoreAllMocks();
  });

  it("reads ':log' from the environment as a String, which is not :log", () => {
    const logWarn = vi.spyOn(logger, "warn").mockImplementation(() => true);
    setEnv("LISTEN_GEM_ADAPTER_WARN_BEHAVIOR", ":log");
    Listen.adapterWarn("message");
    expect(logWarn).not.toHaveBeenCalled();
    setEnv("LISTEN_GEM_ADAPTER_WARN_BEHAVIOR", "log");
    Listen.adapterWarn("message");
    expect(logWarn).toHaveBeenCalledWith("message");
  });
});
