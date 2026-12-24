import "../helper.js";
import { describe, it } from "vitest";

describe("Fork safety", () => {
  describe("using the meta protocol", () => {
    // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" — `fork`: the child uses the client it inherits from the parent.
    it.skip("automatically reconnects after fork", () => {});
  });
});

describe("Fork safety of the inherited connection", () => {
  describe("using the meta protocol", () => {
    // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" — `fork`: the child closes the client it inherits from the parent.
    it.skip("does not resend buffered quiet writes when a forked child closes the client", () => {});
    // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" — `fork`: the child closes the client it inherits from the parent.
    it.skip("leaves the parent TLS session usable after a forked child closes the client", () => {});
  });
});
