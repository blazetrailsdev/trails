import { describe, expect, it } from "vitest";
import "./helper.js";
import { KeyGrouping } from "../lib/key-grouping.js";
import { NetworkError, RingError } from "../lib/dalli.js";

function hostFor(groups: () => Map<unknown, string[]>, failover: boolean) {
  const host = Object.assign(Object.create(KeyGrouping), {
    _ring: { keysGroupedByServer: async () => groups(), isFailover: () => failover },
    _unrouted: null,
    _unroutedOnFirstAttempt: undefined,
  });
  return host as unknown as {
    groupsForKeys(keys: string[], action: string): Promise<Map<unknown, string[]>>;
    raiseForUnroutedBang(verb: string): void;
  };
}

describe("Dalli::KeyGrouping", () => {
  it("leaves out keys with no server and raises for them after a write", async () => {
    const server = {};
    const host = hostFor(
      () =>
        new Map<unknown, string[]>([
          [server, ["a"]],
          [null, ["b"]],
        ]),
      true,
    );

    const groups = await host.groupsForKeys(["a", "b"], "set");

    expect([...groups.entries()]).toEqual([[server, ["a"]]]);
    expect(() => host.raiseForUnroutedBang("written")).toThrow(
      new RingError("No server available for 1 keys, which were not written"),
    );
  });

  it("raises NetworkError on a retry that loses a server without failover", async () => {
    const server = {};
    let attempt = 0;
    const host = hostFor(
      () =>
        attempt++ === 0
          ? new Map<unknown, string[]>([[server, ["a", "b"]]])
          : new Map<unknown, string[]>([
              [server, ["a"]],
              [null, ["b"]],
            ]),
      false,
    );

    await host.groupsForKeys(["a", "b"], "get");
    expect(() => host.raiseForUnroutedBang("written")).not.toThrow();
    await expect(host.groupsForKeys(["a", "b"], "get")).rejects.toThrow(
      new NetworkError(
        "1 keys had a server that failed during this request and is still unreachable after retrying",
      ),
    );
  });
});
