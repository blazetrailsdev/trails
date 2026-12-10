import { CannotDistribute, CommandError, Distributed } from "@blazetrails/redis";
import { afterEach, describe, expect, it } from "vitest";
import { NODES, PORT } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("Distributed dispatch", () => {
  const opened: Distributed[] = [];
  const build = () => {
    const redis = new Distributed([...NODES, `redis://127.0.0.1:${PORT}/14`]);
    opened.push(redis);
    return redis;
  };

  afterEach(async () => {
    for (const redis of opened.splice(0)) await redis.close();
  });

  it("fans himport_prepare, himport_discard and himport_discard_all out to each node", async () => {
    const r = build();
    const outcomes = [];
    for (const call of [
      () => r.himportPrepare("fs", ["f1"]),
      () => r.himportDiscard("fs"),
      () => r.himportDiscardAll(),
    ]) {
      outcomes.push(await call().catch((error: unknown) => error));
    }
    expect(
      outcomes.every(
        (outcome) =>
          outcome instanceof CommandError || (Array.isArray(outcome) && outcome.length === 2),
      ),
    ).toBe(true);
  });

  it("names FCALL_RO when it cannot distribute", async () => {
    const r = build();
    const keys = r.nodes.map(
      (node) =>
        Array.from({ length: 101 }, (_, i) => `fcall:${i}`).find(
          (k) => r.nodeFor(k).id === node.id,
        )!,
    );
    await expect(r.fcallRo("f", keys, [])).rejects.toThrow(
      new CannotDistribute("fcall_ro").message,
    );
  });
});
