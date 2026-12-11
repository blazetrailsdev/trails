import { describe, expect, it, vi } from "vitest";

import { Config } from "../../../lib/event/config.js";
import { Queue } from "../../../lib/event/queue.js";
import { Listener } from "../../../lib/listener.js";
import { QueueOptimizer } from "../../../lib/queue-optimizer.js";
import { Silencer } from "../../../lib/silencer.js";

describe("Listen::Event::Config", () => {
  describe("with a given block", () => {
    const myblock = vi.fn();
    const subject = () =>
      new Config(
        new Listener(),
        new Queue(new Queue.Config(false)),
        new QueueOptimizer(new QueueOptimizer.Config(null, new Silencer())),
        1.234,
        (...args) => myblock(...args),
      );

    it("calls the block", async () => {
      await subject().call(["foo"], ["bar"], []);
      expect(myblock).toHaveBeenCalledWith(["foo"], ["bar"], []);
    });

    it("is callable", () => {
      expect(subject().isCallable()).toBeTruthy();
    });
  });
});
