import { Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed } from "../helper.js";
import { Bless } from "../lint/bless.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedCommandsOnBless", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Bless(t);

  it("bless scan is not implemented", () => {
    expect(() => r().blessScan(0, "NO-EVICT")).toThrow(NotImplementedError);
  });

  it("bless scan each returns enumerator without block", () => {
    expect(r().blessScanEach("NO-EVICT")).toBeInstanceOf(Enumerator);
  });

  it("bless scan each", () =>
    t.targetVersion("8.12", async () => {
      const blessed = ["b1", "b2", "b3"];
      for (const key of [...blessed, "plain1", "plain2"]) await r().set(key, "v");
      for (const key of blessed) await r().blessSet(key, "NO-EVICT");

      const all = (await (r().blessScanEach("NO-EVICT") as Enumerator).toA()) as string[];
      expect([...new Set(all)].sort()).toEqual(blessed);

      const yielded: string[] = [];
      await r().blessScanEach("NO-EVICT", { count: 2 }, (key) => yielded.push(key));
      expect([...new Set(yielded)].sort()).toEqual(blessed);
    }));
});
