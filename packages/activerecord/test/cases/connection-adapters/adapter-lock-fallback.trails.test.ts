import { afterEach, beforeEach, expect, it } from "vitest";
import { asyncContextAdapterConfig } from "@blazetrails/ruby-compat/async-context-adapter";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { AbstractAdapter } from "../../../lib/connection-adapters/abstract-adapter.js";

let previous: string | null;
beforeEach(() => {
  previous = asyncContextAdapterConfig.adapter;
  asyncContextAdapterConfig.adapter = "fallback";
});
afterEach(() => {
  asyncContextAdapterConfig.adapter = previous;
});

it("a fiber-locked adapter releases its lock after an awaited block on the fallback context", async () => {
  const adapter = Object.create(AbstractAdapter.prototype) as AbstractAdapter;
  adapter.setLockThread(Fiber.current());
  let done!: Promise<unknown>;
  const fiber = new Fiber(() => {
    done = Promise.resolve(
      adapter.lock.synchronize(async () => {
        await null;
        return "ran";
      }),
    );
  });
  fiber.resume();
  await expect(done).resolves.toBe("ran");
});
