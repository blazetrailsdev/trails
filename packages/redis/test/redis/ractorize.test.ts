import { describe, it } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestRactorize", () => {
  // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" (Ractors) — a Worker shares no client with its parent.
  it.skip("errors are translated in a non main ractor", () => {});
});
