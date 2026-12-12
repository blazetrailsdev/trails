import { describe, it, expect } from "vitest";
import { Monitor } from "@blazetrails/ruby-compat/monitor";
import { LoadInterlockAwareMonitor } from "../../lib/concurrency/load-interlock-aware-monitor.js";
import { deprecator } from "../../lib/deprecator.js";
import { assertDeprecated } from "../../lib/testing/deprecation.js";

type MonitorConstant = { new: () => Monitor };

describe("LoadInterlockAwareMonitorTest", () => {
  it("deprecated constant resolves to monitor", async () => {
    let monitor: Monitor | null = null;
    await assertDeprecated(
      /ActiveSupport::Concurrency::LoadInterlockAwareMonitor is deprecated/,
      deprecator(),
      () => {
        monitor = (LoadInterlockAwareMonitor as unknown as MonitorConstant).new();
      },
    );
    expect(monitor).toBeInstanceOf(Monitor);
  });

  it("deprecated constant can synchronize", async () => {
    await assertDeprecated(
      /ActiveSupport::Concurrency::LoadInterlockAwareMonitor is deprecated/,
      deprecator(),
      async () => {
        const monitor = (LoadInterlockAwareMonitor as unknown as MonitorConstant).new();
        let result: number | null = null;
        await monitor.synchronize(() => {
          result = 42;
        });
        expect(result).toBe(42);
      },
    );
  });
});
