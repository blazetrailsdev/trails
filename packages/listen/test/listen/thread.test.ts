import { Exception } from "@blazetrails/ruby-compat/exception";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { block as rbBlock } from "@blazetrails/ruby-compat/hash";
import { afterEach, describe, expect, it, vi } from "vitest";

import { logger } from "../../lib/logger.js";
import { Thread } from "../../lib/thread.js";

class ScriptError extends Exception {}
class TestExceptionDerivedFromException extends Exception {}

describe("Listen::Thread", () => {
  const raiseNestedExceptionBlock = () => {
    try {
      try {
        throw new ArgumentError("boom!");
      } catch (e) {
        throw new RuntimeError("nested inner", { cause: e });
      }
    } catch (e) {
      throw new RuntimeError("nested outer", { cause: e });
    }
  };

  const raiseScriptErrorBlock = () => {
    throw new ScriptError("ruby typo!");
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe(".new", () => {
    const name = "worker_thread";
    const subject = (block: () => unknown = () => {}) => Thread.new(name, block);

    it("calls Thread.new", async () => {
      const rescueAndLog = vi.spyOn(Thread, "rescueAndLog");
      const thread = subject();
      await thread.join();
      expect(rescueAndLog).toHaveBeenCalledWith(thread.name, expect.anything(), expect.anything());
      expect(rescueAndLog).toHaveBeenCalledWith(
        `listen-${name}`,
        expect.anything(),
        expect.anything(),
      );
    });

    describe("when exception raised", () => {
      const block = () => {
        throw new ArgumentError("boom!");
      };

      it("rescues and logs exceptions", async () => {
        const pattern =
          "Exception rescued in listen-worker_thread:\nArgumentError: boom!\n.*\\/listen\\/thread\\.test\\.ts";
        const error = vi.spyOn(logger(), "error").mockImplementation(() => true);
        await subject(block).join();
        expect(error).toHaveBeenCalledWith(expect.stringMatching(new RegExp(pattern)));
      });

      it("rescues and logs backtrace + exception backtrace", async () => {
        const pattern =
          "Exception rescued in listen-worker_thread:\nArgumentError: boom!\n.*\\/listen\\/thread\\.test\\.ts.*--- Thread.new ---.*\\/listen\\/thread\\.test\\.ts";
        const error = vi.spyOn(logger(), "error").mockImplementation(() => true);
        await subject(block).join();
        expect(error).toHaveBeenCalledWith(expect.stringMatching(new RegExp(pattern, "s")));
      });
    });

    describe("when exception raised that is not derived from StandardError", () => {
      for (const exception of [TestExceptionDerivedFromException]) {
        describe(exception.name, () => {
          it("does not rescue", async () => {
            const error = vi.spyOn(logger(), "error");
            await expect(
              Thread.rescueAndLog(
                "listen-worker_thread",
                rbBlock(() => {
                  throw new exception("boom!");
                }),
              ),
            ).rejects.toThrow(new exception("boom!"));
            expect(error).not.toHaveBeenCalledWith(expect.anything());
          });
        });
      }
    });

    describe("when nested exceptions raised", () => {
      it("details exception causes", async () => {
        const pattern =
          "RuntimeError: nested outer\n--- Caused by: ---\nRuntimeError: nested inner\n--- Caused by: ---\nArgumentError: boom!\n";
        const error = vi.spyOn(logger(), "error").mockImplementation(() => true);
        await subject(raiseNestedExceptionBlock).join();
        expect(error).toHaveBeenCalledWith(expect.stringContaining(pattern));
      });
    });
  });

  describe(".rescue_and_log", () => {
    it("rescues and logs nested exceptions", async () => {
      const pattern =
        "Exception rescued in method:\nRuntimeError: nested outer\n--- Caused by: ---\nRuntimeError: nested inner\n--- Caused by: ---\nArgumentError: boom!\n";
      const error = vi.spyOn(logger(), "error").mockImplementation(() => true);
      await Thread.rescueAndLog("method", rbBlock(raiseNestedExceptionBlock));
      expect(error).toHaveBeenCalledWith(expect.stringContaining(pattern));
    });

    describe("when exception raised that is not derived from StandardError", () => {
      it("raises out", async () => {
        await expect(Thread.rescueAndLog("method", rbBlock(raiseScriptErrorBlock))).rejects.toThrow(
          new ScriptError("ruby typo!"),
        );
      });
    });
  });
});
