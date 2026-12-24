import "./helper.js";
import { describe, it } from "vitest";

const GEM_COMPATIBILITY_TEST_GEMS = { "resolv-replace": "resolv-replace", socksify: "socksify" };

describe("gem compatibility", () => {
  for (const gemName of Object.keys(GEM_COMPATIBILITY_TEST_GEMS)) {
    describe(`with ${gemName} gem`, () => {
      // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" — `fork`: the round trip runs in a forked child after a gem monkey-patches TCPSocket.
      it.skip("can perform basic operations after gem is required", () => {});
    });
  }
});
