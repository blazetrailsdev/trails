import { describe, it } from "vitest";

describe("Keys that need base64 encoding", () => {
  // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `expect_reply_keys` checks a meta pipeline's state, and binary replies match requests by opaque.
  it.skip("checks reply keys only when asked to", () => {});
});
