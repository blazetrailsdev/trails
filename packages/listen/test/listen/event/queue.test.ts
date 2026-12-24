import { ArgumentError, Dir, Pathname } from "@blazetrails/ruby-compat";
import { Queue as ThreadQueue } from "@blazetrails/ruby-compat/queue";
import type {} from "@blazetrails/vitest-matchers";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Queue } from "../../../lib/event/queue.js";

describe("Listen::Event::Queue", () => {
  const subject = (relative: boolean) => new Queue(new Queue.Config(relative));

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("#empty?", () => {
    describe("when empty", () => {
      it("is expected to be_empty", () => {
        vi.spyOn(ThreadQueue.prototype, "isEmpty").mockReturnValue(true);
        expect(subject(false)).toBeEmpty();
      });
    });

    describe("when not empty", () => {
      it("is expected not to be_empty", () => {
        vi.spyOn(ThreadQueue.prototype, "isEmpty").mockReturnValue(false);
        expect(subject(false)).not.toBeEmpty();
      });
    });
  });

  describe("#pop", () => {
    describe("when empty", () => {
      it("forward the call to the queue", async () => {
        vi.spyOn(ThreadQueue.prototype, "pop").mockReturnValue(Promise.resolve("foo"));
        expect(await subject(false).pop()).toBe("foo");
      });
    });
  });

  describe("#<<", () => {
    describe("when relative option is true", () => {
      describe("when watched dir is the current dir", () => {
        it("registers relative paths", () => {
          const push = vi.spyOn(ThreadQueue.prototype, "push");
          subject(true).append(["file", "modified", Dir.pwd(), "foo", {}]);
          expect(push).toHaveBeenCalledWith(["file", "modified", ".", "foo", {}]);
        });
      });

      describe("when watched dir is not the current dir", () => {
        it("registers relative path", () => {
          const push = vi.spyOn(ThreadQueue.prototype, "push");
          const watchedDir = new Pathname(Dir.pwd()).dirname().toString();
          subject(true).append(["file", "modified", watchedDir, "foo", {}]);
          expect(push).toHaveBeenCalledWith(["file", "modified", "..", "foo", {}]);
        });
      });

      describe("when watched dir is on another drive", () => {
        it("registers full path", () => {
          const push = vi.spyOn(ThreadQueue.prototype, "push");
          vi.spyOn(Pathname.prototype, "relativePathFrom").mockImplementation(() => {
            throw new ArgumentError();
          });
          subject(true).append(["file", "modified", "d:/foo", "foo", {}]);
          expect(push).toHaveBeenCalledWith(["file", "modified", "d:/foo", "foo", {}]);
        });
      });
    });
  });
});
