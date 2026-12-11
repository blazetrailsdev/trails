import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

class ScriptError extends Error {}

import type { Config } from "../../../lib/event/config.js";
import { Processor } from "../../../lib/event/processor.js";
import type { QueueEvent } from "../../../lib/event/queue.js";
import { setLogger } from "../../../lib/logger.js";
import { MonotonicTime } from "../../../lib/monotonic-time.js";

type Status = "stopped" | "paused" | "processing";

describe("Listen::Event::Processor", () => {
  const event = ["file", "modified", "foo", "bar", null] as QueueEvent;
  let sequence: Record<number, Status>;
  let state: { monotonicTime: number };
  let eventQueue: { isEmpty: () => boolean; pop: ReturnType<typeof vi.fn> };
  let listener: {
    isStopped(): boolean;
    isPaused(): boolean;
    waitForState: ReturnType<typeof vi.fn>;
  };
  let config: {
    listener: typeof listener;
    eventQueue: typeof eventQueue;
    sleep: ReturnType<typeof vi.fn>;
    call: ReturnType<typeof vi.fn>;
    isCallable: ReturnType<typeof vi.fn>;
    optimizeChanges: ReturnType<typeof vi.fn>;
  };
  let reasons: { isEmpty: () => boolean; pop: ReturnType<typeof vi.fn> };
  const subject = () => new Processor(config as unknown as Config, reasons as never);

  const statusForTime = (time: number) => {
    const previousStateTimestamps = Object.keys(sequence)
      .map(Number)
      .filter((k) => !(k > time));
    return sequence[Math.max(...previousStateTimestamps)];
  };

  beforeEach(() => {
    sequence = {};
    state = { monotonicTime: 0.0 };
    eventQueue = { isEmpty: () => true, pop: vi.fn() };
    listener = {
      isStopped: () => statusForTime(state.monotonicTime) === "stopped",
      isPaused: () => statusForTime(state.monotonicTime) === "paused",
      waitForState: vi.fn(),
    };
    config = {
      listener,
      eventQueue,
      sleep: vi.fn(),
      call: vi.fn(),
      isCallable: vi.fn(),
      optimizeChanges: vi.fn(),
    };
    reasons = { isEmpty: () => true, pop: vi.fn() };
    vi.spyOn(MonotonicTime, "now").mockImplementation(() => state.monotonicTime);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setLogger(null);
  });

  describe("#loop_for", () => {
    describe("when stopped", () => {
      beforeEach(() => {
        sequence[0.0] = "stopped";
      });

      describe("with pending changes", () => {
        beforeEach(() => {
          eventQueue.isEmpty = () => false;
        });

        it("does not change the event queue", async () => {
          eventQueue.pop.mockResolvedValue(event);
          await subject().loopFor(1);
          expect(eventQueue.pop).toHaveBeenCalledTimes(1);
        });

        it("does not sleep", async () => {
          eventQueue.pop.mockResolvedValue(event);
          const t = MonotonicTime.now();
          await subject().loopFor(1);
          const diff = MonotonicTime.now() - t;
          expect(diff).toBeLessThan(0.02);
          expect(config.sleep).not.toHaveBeenCalled();
          expect(eventQueue.pop).toHaveBeenCalledTimes(1);
        });
      });
    });

    describe("when not stopped", () => {
      describe("when initially paused", () => {
        beforeEach(() => {
          sequence[0.0] = "paused";
        });

        describe("when stopped after sleeping", () => {
          beforeEach(() => {
            sequence[0.2] = "stopped";
          });

          it("sleeps, waiting to be woken up", async () => {
            config.sleep.mockImplementation(() => {
              state.monotonicTime = 0.6;
            });
            eventQueue.pop.mockResolvedValue(event);
            await subject().loopFor(1);
            expect(config.sleep).toHaveBeenCalledTimes(1);
            expect(eventQueue.pop).toHaveBeenCalledTimes(1);
          });

          it("breaks", async () => {
            eventQueue.pop.mockResolvedValue(event);
            config.sleep.mockImplementation(() => {
              state.monotonicTime = 0.6;
            });
            await subject().loopFor(1);
            expect(config.call).not.toHaveBeenCalled();
            expect(eventQueue.pop).toHaveBeenCalledTimes(1);
          });
        });

        describe("when still paused after sleeping", () => {
          describe("when there were no events before", () => {
            beforeEach(() => {
              sequence[1.0] = "stopped";
            });

            it("sleeps for latency to possibly later optimize some events", async () => {
              config.sleep.mockImplementation((seconds: number) => {
                state.monotonicTime += seconds === 1.0 ? 1.0 : 0.6;
              });

              eventQueue.pop.mockResolvedValue(event);
              await subject().loopFor(1);
              expect(eventQueue.pop).toHaveBeenCalledTimes(1);
            });
          });

          describe("when there were no events for ages", () => {
            beforeEach(() => {
              sequence[3.5] = "stopped";
            });

            it("still does not process events because it is paused", async () => {
              config.sleep.mockImplementation(() => {
                state.monotonicTime += 2.0;
              });

              listener.waitForState.mockImplementation((...args: string[]) => {
                if (args.join() !== "initializing,backendStarted,processingEvents,stopped") {
                  throw new Error(`unexpected arguments ${args.join()}`);
                }
                state.monotonicTime += 3.0;
                throw new ScriptError("done");
              });

              eventQueue.pop.mockResolvedValue(event);
              await expect(subject().loopFor(1)).rejects.toThrow(new ScriptError("done"));
              expect(eventQueue.pop).toHaveBeenCalledTimes(1);
            });
          });
        });
      });

      describe("when initially processing", () => {
        beforeEach(() => {
          sequence[0.0] = "processing";
        });

        describe("when event queue is empty", () => {
          describe("when stopped after sleeping", () => {
            beforeEach(() => {
              sequence[0.2] = "stopped";
            });

            it("sleeps, waiting to be woken up", async () => {
              eventQueue.pop.mockResolvedValue(event);
              config.sleep.mockImplementation(() => {
                state.monotonicTime = 0.6;
              });

              await subject().loopFor(1);
              expect(config.sleep).toHaveBeenCalledTimes(1);
              expect(eventQueue.pop).toHaveBeenCalledTimes(1);
            });

            it("breaks", async () => {
              config.sleep.mockImplementation(() => {
                state.monotonicTime = 0.6;
              });

              eventQueue.pop.mockResolvedValue(event);
              await subject().loopFor(1);
              expect(config.call).not.toHaveBeenCalled();
              expect(eventQueue.pop).toHaveBeenCalledTimes(1);
            });
          });
        });

        describe("when event queue has events", () => {
          describe("when there were events ages ago", () => {
            beforeEach(() => {
              sequence[3.5] = "stopped";
            });

            it("processes events", async () => {
              const empties = [false, false, true];
              eventQueue.isEmpty = () => empties.shift() ?? true;

              config.isCallable.mockReturnValue(true);

              const change = ["file", "modified", "foo", "bar"];
              const resultingChanges = { modified: ["foo"], added: [], removed: [] };
              eventQueue.pop.mockResolvedValue(change);

              config.optimizeChanges.mockImplementation((changes: unknown[]) =>
                changes.length === 3 && changes.every((c) => c === change)
                  ? resultingChanges
                  : null,
              );

              const finalChanges = [["foo"], [], []];
              let changes: unknown[] | null = null;
              config.call.mockImplementation((...args: unknown[]) => {
                state.monotonicTime = 4.0;
                changes = args;
              });

              const processor = subject();
              processor["__rememberTimeOfFirstUnprocessedEvent"] = -3;
              await processor.loopFor(1);
              expect(changes).toEqual(finalChanges);
              expect(config.isCallable).toHaveBeenCalledTimes(1);
            });
          });
        });
      });
    });
  });

  describe("_process_changes", () => {
    describe("when it raises an exception derived from StandardError", () => {
      beforeEach(() => {
        eventQueue.isEmpty = () => true;
        config.isCallable.mockReturnValue(true);
        const resultingChanges = { modified: ["foo"], added: [], removed: [] };
        config.optimizeChanges.mockReturnValue(resultingChanges);
        config.call
          .mockImplementationOnce(() => {
            throw new ArgumentError("bang!");
          })
          .mockImplementationOnce(() => null)
          .mockImplementationOnce(() => {
            throw new RuntimeError("error!");
          });
      });

      it("rescues and logs exception and continues", async () => {
        const logger = { error: vi.fn(), debug: vi.fn() };
        setLogger(logger as never);
        const processor = subject();
        await processor._processChanges(event);
        await processor._processChanges(event);
        await processor._processChanges(event);
        expect(logger.error).toHaveBeenNthCalledWith(
          1,
          expect.stringMatching(/Exception rescued in _process_changes:\nArgumentError: bang!/),
        );
        expect(logger.error).toHaveBeenNthCalledWith(
          2,
          expect.stringMatching(/Exception rescued in _process_changes:\nRuntimeError: error!/),
        );
        expect(logger.debug).toHaveBeenNthCalledWith(
          1,
          expect.stringMatching(/Callback \(exception\) took/),
        );
        expect(logger.debug).toHaveBeenNthCalledWith(2, expect.stringMatching(/Callback took/));
        expect(logger.debug).toHaveBeenNthCalledWith(
          3,
          expect.stringMatching(/Callback \(exception\) took/),
        );
      });
    });
  });
});
