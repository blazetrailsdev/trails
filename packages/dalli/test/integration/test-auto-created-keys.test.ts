import { describe, it } from "vitest";

describe("Keys that need base64 encoding", () => {
  // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — the base64 key name is the meta `b` flag, and a binary request sends the key's bytes.
  it.skip("creates counters that memcached names by their base64 key", () => {});

  // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `expect_reply_keys` checks a meta pipeline's state, and binary replies match requests by opaque.
  it.skip("checks reply keys only when asked to", () => {});
});
