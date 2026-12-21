import { describe, it } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestForkSafety", () => {
  // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" (`fork`) — Node cannot fork the process with the client's heap.
  it.skip("fork safety", () => {});
});
