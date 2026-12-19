import { afterEach, describe, expect, it } from "vitest";
import {
  asyncContextAdapterConfig,
  getAsyncContext,
} from "@blazetrails/ruby-compat/async-context-adapter";
import { ThreadPoolExecutor } from "@blazetrails/ruby-compat/thread-pool-executor";
import { Response as LiveResponse } from "../../../lib/action-controller/metal/live.js";
import { Request } from "../../../lib/action-dispatch/http/request.js";

describe("ActionController", () => {
  describe("Live", () => {
    describe("ResponseTest", () => {
      afterEach(() => {
        asyncContextAdapterConfig.adapter = null;
      });

      it("a turn awaits a commit made by a pool task it queued, without AsyncLocalStorage", async () => {
        asyncContextAdapterConfig.adapter = "fallback";
        const adapter = getAsyncContext();
        const pool = new ThreadPoolExecutor({ minThreads: 0, maxThreads: 1, maxQueue: 0 });
        const response = await LiveResponse.new();
        response.request = Request.empty();
        await adapter.turn!(undefined, async () => {
          pool.post(() => response.commitBang());
          await response.awaitCommit();
        });
        expect(response.committed).toBe(true);
        pool.shutdown();
      });
    });
  });
});
