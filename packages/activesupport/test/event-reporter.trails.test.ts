import { Thread } from "@blazetrails/ruby-compat/thread";
import { describe, expect, it } from "vitest";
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
