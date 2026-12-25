import { describe, it } from "vitest";

describe("RactorTest", () => {
  // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" (Ractors) — a Worker shares no client with its parent.
  it.skip("get and set within ractor", () => {});

  // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" (Ractors) — a Worker shares no client with its parent.
  it.skip("multiple ractors", () => {});
});
