import { ConditionVariable } from "@blazetrails/ruby-compat/mutex";
import type { Thread } from "@blazetrails/ruby-compat/thread";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";

import { Error as ListenError } from "../../../lib/error.js";
import type { Config } from "../../../lib/event/config.js";
import { Loop } from "../../../lib/event/loop.js";
import { Processor } from "../../../lib/event/processor.js";
import { Thread as ListenThread } from "../../../lib/thread.js";

describe("Listen::Event::Loop", () => {
  let config: { minDelayBetweenEvents: number };
  let thread: { join: ReturnType<typeof vi.fn>; isAlive: () => boolean };
  let loopFor: Mock<Processor["loopFor"]>;
  const subject = () => new Loop(config as unknown as Config);

  let blocks: unknown[];
  const threadRunsBlock = () =>
    vi.spyOn(ListenThread, "new").mockImplementation((_name, block) => {
      blocks.push(block());
      return thread as unknown as Thread;
    });

  beforeEach(() => {
    config = { minDelayBetweenEvents: 1.234 };
    thread = { join: vi.fn(), isAlive: () => true };
    loopFor = vi.fn<Processor["loopFor"]>();
    blocks = [];
    vi.spyOn(Processor.prototype, "loopFor").mockImplementation(loopFor);
  });

  afterEach(async () => {
    await Promise.all(blocks);
    vi.restoreAllMocks();
  });

  describe("#start", () => {
    it("is started", async () => {
      const threadNew = threadRunsBlock();
      const loop = subject();
      await loop.start();
      expect(loopFor).toHaveBeenCalledWith(1.234);
      expect(threadNew).toHaveBeenCalledWith("wait_thread", expect.anything());
      expect(loop.isStarted()).toBeTruthy();
    });

    describe("when start is called again", () => {
      it("returns silently", async () => {
        const threadNew = threadRunsBlock();
        const loop = subject();
        await loop.start();
        expect(loopFor).toHaveBeenCalledWith(1.234);
        expect(threadNew).toHaveBeenCalledWith("wait_thread", expect.anything());
        await expect(loop.start()).resolves.not.toThrow();
        expect(threadNew).toHaveBeenCalledTimes(1);
      });
    });

    describe("when state change to :started takes longer than 5 seconds", () => {
      it("raises Error::NotStarted", async () => {
        vi.spyOn(ListenThread, "new").mockReturnValue(thread as unknown as Thread);
        vi.spyOn(ConditionVariable.prototype, "wait").mockResolvedValue(null);
        await expect(subject().start()).rejects.toThrow(
          new ListenError.NotStarted("thread didn't start in 5.0 seconds (in state: :starting)"),
        );
      });
    });
  });

  describe("when set up / started", () => {
    let loop: Loop;

    beforeEach(async () => {
      threadRunsBlock();
      loop = subject();
      await loop.start();
    });

    describe("#stop", () => {
      it("frees the thread", async () => {
        await loop.stop();
      });

      it("waits for the thread to finish", async () => {
        await loop.stop();
        expect(thread.join).toHaveBeenCalled();
      });

      it("sets the reason for waking up", async () => {
        await loop.stop();
      });
    });
  });
});
