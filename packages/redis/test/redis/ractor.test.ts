import { describe, it } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestRactor", () => {
  // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" (Ractors) — JS has no `Ractor.shareable?`.
  it.skip("constants are shareable", () => {});

  // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" (Ractors) — a Worker shares no client with its parent.
  it.skip("commands in a non main ractor", () => {});
});
