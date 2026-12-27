import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed, PORT } from "../helper.js";
import { assertRaises, Himport } from "../lint/himport.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedHimport", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Himport(t);

  it("himport prepare returns ok", () =>
    t.targetVersion("8.9", async () => {
      expect(await r().himportPrepare("fs", ["f1", "f2"])).toEqual(["OK"]);
    }));

  it("himport discard semantics", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("fs", ["f1"]);
      await r().himportSet("k1", "fs", ["v"]);

      expect(await r().himportDiscard("fs")).toEqual([1]);
      expect(await r().himportDiscard("fs")).toEqual([0]);

      const error = await assertRaises(() => r().himportSet("k2", "fs", ["v"]));
      expect(error.message).toMatch(/no such fieldset/);

      expect(await r().hgetall("k1")).toEqual({ f1: "v" });
    }));

  it("himport discard all counts", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("fs1", ["f1"]);
      await r().himportPrepare("fs2", ["f1", "f2"]);

      expect(await r().himportDiscardAll()).toEqual([2]);
      expect(await r().himportDiscardAll()).toEqual([0]);
    }));

  it("prepare fans out to all nodes", () =>
    t.targetVersion("8.9", async () => {
      await r().addNode(`redis://127.0.0.1:${PORT}/14`);
      await r().flushdb();

      const [keyA, keyB] = keysOnDistinctNodes();

      expect(await r().himportPrepare("fs", ["f1"])).toEqual(["OK", "OK"]);
      expect(await r().himportSet(keyA, "fs", ["a"])).toBe("OK");
      expect(await r().himportSet(keyB, "fs", ["b"])).toBe("OK");
    }));

  it("prepare called directly on a node does not cover the ring", () =>
    t.targetVersion("8.9", async () => {
      await r().addNode(`redis://127.0.0.1:${PORT}/14`);
      await r().flushdb();

      const [keyA, keyB] = keysOnDistinctNodes();

      await r().nodes[0].himportPrepare("fs", ["f1"]);

      expect(await r().himportSet(keyA, "fs", ["v"])).toBe("OK");
      const error = await assertRaises(() => r().himportSet(keyB, "fs", ["v"]));
      expect(error.message).toMatch(/no such fieldset/);
    }));

  it("discard fans out", () =>
    t.targetVersion("8.9", async () => {
      await r().addNode(`redis://127.0.0.1:${PORT}/14`);
      await r().flushdb();

      await r().himportPrepare("fs", ["f1"]);
      expect(await r().himportDiscard("fs")).toEqual([1, 1]);

      await r().himportPrepare("fs1", ["f1"]);
      await r().himportPrepare("fs2", ["f1"]);
      expect(await r().himportDiscardAll()).toEqual([2, 2]);
    }));

  it("key tags route himport set", () =>
    t.targetVersion("8.9", async () => {
      await r().addNode(`redis://127.0.0.1:${PORT}/14`);
      await r().flushdb();

      expect(r().nodeFor("{tag}k2").id).toBe(r().nodeFor("{tag}k1").id);

      await r().himportPrepare("fs", ["f1"]);
      expect(await r().himportSet("{tag}k1", "fs", ["v1"])).toBe("OK");
      expect(await r().himportSet("{tag}k2", "fs", ["v2"])).toBe("OK");
    }));

  it("add node receives registered fieldsets", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("fs", ["f1"]);
      await r().addNode(`redis://127.0.0.1:${PORT}/14`);
      await r().flushdb();

      const [keyA, keyB] = keysOnDistinctNodes();
      expect(await r().himportSet(keyA, "fs", ["a"])).toBe("OK");
      expect(await r().himportSet(keyB, "fs", ["b"])).toBe("OK");

      await r().nodeFor(keyB).disconnectBang();
      expect(await r().himportSet(keyB, "fs", ["b2"])).toBe("OK");
    }));

  it("add node replays snapshotted field names", () =>
    t.targetVersion("8.9", async () => {
      const field = new TextEncoder().encode("f1");
      await r().himportPrepare("fs", [field]);
      field.set(new TextEncoder().encode("ch"));

      await r().addNode(`redis://127.0.0.1:${PORT}/14`);
      await r().flushdb();
      const [, keyB] = keysOnDistinctNodes();

      expect(await r().himportSet(keyB, "fs", ["value"])).toBe("OK");
      expect(await r().hgetall(keyB)).toEqual({ f1: "value" });
    }));

  it("add node does not receive discarded fieldsets", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("fs", ["f1"]);
      await r().himportDiscard("fs");
      await r().addNode(`redis://127.0.0.1:${PORT}/14`);
      await r().flushdb();

      const [, keyB] = keysOnDistinctNodes();
      const error = await assertRaises(() => r().himportSet(keyB, "fs", ["v"]));
      expect(error.message).toMatch(/no such fieldset/);
    }));

  it("himport set recovers per node", () =>
    t.targetVersion("8.9", async () => {
      await r().addNode(`redis://127.0.0.1:${PORT}/14`);
      await r().flushdb();

      const [keyA] = keysOnDistinctNodes();
      await r().himportPrepare("fs", ["f1"]);

      await r().nodeFor(keyA).disconnectBang();

      expect(await r().himportSet(keyA, "fs", ["v"])).toBe("OK");
    }));

  function keysOnDistinctNodes(): [string, string] {
    const keys = Array.from({ length: 101 }, (_, i) => `himport:${i}`);
    const keyA = keys.find((k) => r().nodeFor(k).id === r().nodes[0].id);
    const keyB = keys.find((k) => r().nodeFor(k).id === r().nodes[1].id);
    expect(keyA).not.toBeUndefined();
    expect(keyB).not.toBeUndefined();
    return [keyA!, keyB!];
  }
});
