import { describe, expect, it } from "vitest";
import { Continuation } from "../../lib/continuation.js";

describe("ActiveJob::Continuation (trails)", () => {
  it("reads the step names of a serialized job as Strings", () => {
    const job = {} as ConstructorParameters<typeof Continuation>[0];
    const progress = { completed: [":a", "a"], current: [":b", 1] };
    const continuation = new Continuation(job, progress);
    expect(continuation.completed).toEqual(["::a", ":a"]);
    expect(continuation.current!.name).toBe("::b");
    expect(continuation.toH()).toEqual(progress);
  });
});
