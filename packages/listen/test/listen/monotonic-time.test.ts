import { Process } from "@blazetrails/ruby-compat/process";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MonotonicTime } from "../../lib/monotonic-time.js";

describe("Listen::MonotonicTime", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("module methods", () => {
    describe(".now", () => {
      const subject = () => MonotonicTime.now();
      const tickCount = 0.123;

      describe("when CLOCK_MONOTONIC defined", () => {
        it("returns the CLOCK_MONOTONIC tick count", () => {
          const clockGettime = vi.spyOn(Process, "clockGettime").mockReturnValue(tickCount);
          expect(subject()).toBe(tickCount);
          expect(clockGettime).toHaveBeenCalledWith(Process.CLOCK_MONOTONIC);
        });
      });

      describe("when CLOCK_MONOTONIC not defined but CLOCK_MONOTONIC_RAW defined", () => {
        // PERMANENT-SKIP: CLAUDE.md, "Call-time constant resolution (Ruby autoload → ES imports)".
        it.skip("returns the floating point Time.now", () => {});
      });

      describe("when neither CLOCK_MONOTONIC nor CLOCK_MONOTONIC_RAW defined", () => {
        // PERMANENT-SKIP: CLAUDE.md, "Call-time constant resolution (Ruby autoload → ES imports)".
        it.skip("returns the floating point Time.now", () => {});
      });
    });
  });
});
