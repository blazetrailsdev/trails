import { Process } from "@blazetrails/ruby-compat/process";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MonotonicTime } from "../../lib/monotonic-time.js";

describe("Listen::MonotonicTime", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock("@blazetrails/ruby-compat/process");
    vi.resetModules();
  });

  const load = async (process: object) => {
    vi.resetModules();
    vi.doMock("@blazetrails/ruby-compat/process", () => ({ Process: process }));
    return import("../../lib/monotonic-time.js");
  };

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
        it("returns the floating point Time.now", async () => {
          const clockGettime = vi.fn().mockReturnValue(tickCount);
          const { MonotonicTime: reloaded } = await load({
            CLOCK_MONOTONIC_RAW: ":CLOCK_MONOTONIC_RAW",
            clockGettime,
          });
          expect(reloaded.now()).toBe(tickCount);
          expect(clockGettime).toHaveBeenCalledWith(":CLOCK_MONOTONIC_RAW");
        });
      });

      describe("when neither CLOCK_MONOTONIC nor CLOCK_MONOTONIC_RAW defined", () => {
        it("returns the floating point Time.now", async () => {
          const now = { toF: vi.fn().mockReturnValue(tickCount) };
          const { MonotonicTime: reloaded } = await load({ clockGettime: vi.fn() });
          const { Time } = await import("@blazetrails/date");
          const timeNow = vi.spyOn(Time, "now").mockReturnValue(now as never);
          expect(reloaded.now()).toBe(tickCount);
          expect(timeNow).toHaveBeenCalled();
          expect(now.toF).toHaveBeenCalled();
        });
      });
    });
  });
});
