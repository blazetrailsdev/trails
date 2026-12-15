import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { describe, expect, it, vi } from "vitest";
import { currentErrorReporter } from "../lib/error-reporter.js";
import { TagStack } from "../lib/event-reporter.js";
import { EventReporter } from "../lib/event-reporter.js";

const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

describe("EventReporter across async blocks", () => {
  it("keeps the tags of sibling async blocks apart and restores the opener's", async () => {
    const reporter = new EventReporter();
    const seen = await Promise.all(
      ["a", "b"].map((name) =>
        reporter.tagged({ name }, async () => {
          await tick();
          return TagStack.tags();
        }),
      ),
    );
    expect(seen).toEqual([{ name: "a" }, { name: "b" }]);
    expect(TagStack.tags()).toEqual({});
  });

  it("holds debug mode for an async block only", async () => {
    const reporter = new EventReporter();
    const debugging = reporter.withDebug(async () => {
      await tick();
      return reporter.isDebugMode();
    });
    expect(reporter.isDebugMode()).toBe(false);
    expect(await debugging).toBe(true);
  });

  it("hands a new thread a copy of the tags it was created under", async () => {
    const reporter = new EventReporter();
    const thread = reporter.tagged(
      "outer",
      () =>
        new Thread(async () => {
          await tick();
          return TagStack.tags();
        }),
    );
    expect(await thread.value()).toEqual({ outer: true });
  });
});

describe("EventReporter's synchronous contract", () => {
  it("raises when a subscriber's emit answers a promise", () => {
    const reporter = new EventReporter({ emit: async () => {} }, { raiseOnError: true });
    expect(() => reporter.notify("test_event")).toThrow(ArgumentError);
  });

  it("reports a rejection from an async emit instead of dropping it", async () => {
    const reported: unknown[] = [];
    const error = new Error("boom");
    const reporter = new EventReporter({ emit: () => Promise.reject(error) });
    const report = vi.spyOn(currentErrorReporter, "report").mockImplementation((e) => {
      reported.push(e);
      return null;
    });
    try {
      reporter.notify("test_event");
      await tick();
      expect(reported).toContain(error);
    } finally {
      report.mockRestore();
    }
  });

  it("raises when a filter answers a promise", () => {
    const reporter = new EventReporter({ raiseOnError: true });
    reporter.subscribe({ emit() {} }, async () => true);
    expect(() => reporter.notify("test_event")).toThrow(ArgumentError);
  });

  it("passes a plain object with no emit to subscribe, which raises", () => {
    expect(() => new EventReporter(new Object() as never)).toThrow(ArgumentError);
  });

  it("reads a false payload as no payload", () => {
    const events: unknown[] = [];
    const reporter = new EventReporter({ emit: (event: unknown) => events.push(event) });
    reporter.notify("test_event", false);
    expect((events[0] as { payload: unknown }).payload).toBeNull();
  });
});
