import { Time } from "@blazetrails/date";
import { getChildProcess } from "@blazetrails/ruby-compat/child-process-adapter";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { SignalException } from "@blazetrails/ruby-compat/signal-exception";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Timeout } from "../lib/rack-timeout.js";
import { RackTimeoutTest } from "./test-helper.js";

describe("EnvSettingsTest", () => {
  let t: RackTimeoutTest;

  beforeEach(() => {
    t = new RackTimeoutTest();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("zero wait timeout", async () => {
    await t.withEnv({ RACK_TIMEOUT_WAIT_TIMEOUT: 0 }, async () => {
      await t.get("/", "", {
        HTTP_X_REQUEST_START: t.timeInMsec(Time.now().minus(100) as Time),
      });
      expect(t.lastResponse().isOk).toBeTruthy();
    });
  });

  /* eslint-disable vitest/no-conditional-tests -- mirrors env_settings_test.rb:14-39 */
  if (rbObjRespondTo(getChildProcess(), "fork")) {
    it("service timeout", async () => {
      await t.withEnv({ RACK_TIMEOUT_SERVICE_TIMEOUT: 1 }, async () => {
        await expect(t.get("/sleep")).rejects.toThrow(Timeout.RequestTimeoutError);
      });
    });

    it("term", async () => {
      vi.spyOn(Process, "kill").mockImplementation((signal) => {
        queueMicrotask(() => Thread.main.raise(new SignalException(signal)));
        return 1;
      });
      vi.useFakeTimers();
      await t.withEnv({ RACK_TIMEOUT_TERM_ON_TIMEOUT: 1 }, async () => {
        const raised = expect(t.get("/sleep")).rejects.toThrow(SignalException);
        await vi.advanceTimersByTimeAsync(16_000);
        await raised;
      });
    });
  } else {
    it("service timeout", async () => {
      await t.withEnv({ RACK_TIMEOUT_TERM_ON_TIMEOUT: 1 }, async () => {
        await expect(async () => t.get("/")).rejects.toThrow(NotImplementedError);
      });
    });
  }
  /* eslint-enable vitest/no-conditional-tests */
});
