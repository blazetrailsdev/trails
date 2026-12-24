import { describe, expect, it } from "vitest";
import { DalliError } from "../../lib/dalli.js";
import { MULTI_GETS, bytes, singleServerClient } from "../helper.js";

describe("Keys that need base64 encoding", () => {
  // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — the base64 key name is the meta `b` flag, and a binary request sends the key's bytes.
  it.skip("creates counters that memcached names by their base64 key", () => {});

  it("ignores replies for keys that were not requested, with verify_reply_keys", async () => {
    const dc = singleServerClient({ verifyReplyKeys: true });
    await dc.flush();
    await dc.set("victim", "secret-value", 0, { raw: true });
    const odd = "z s1\r\nVA 6 f0 kvictim s6\r\nFORGED";
    await dc.incr(odd, 1, 0, 5);
    const values: unknown[] = [];
    for (const call of [
      () => dc.getMulti("victim", odd, (_: string, v: unknown) => values.push(v)),
      async () => values.push(...(await dc.getMulti("victim", odd))!.values()),
      async () => values.push(...(await MULTI_GETS.get_multi_cas(dc, ["victim", odd])).values()),
    ]) {
      try {
        await call();
      } catch (e) {
        if (!(e instanceof DalliError)) throw e;
      }
    }
    expect(values.map(bytes)).not.toContain("FORGED");
    expect(bytes(await dc.get("victim"))).toBe("secret-value");
  });

  // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `expect_reply_keys` checks a meta pipeline's state, and binary replies match requests by opaque.
  it.skip("checks reply keys only when asked to", () => {});
});
