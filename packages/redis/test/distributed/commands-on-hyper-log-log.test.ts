import { CannotDistribute } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedCommandsOnHyperLogLog", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("pfmerge", async () => {
    await expect(async () => {
      await r().pfadd("foo", "s1");
      await r().pfadd("bar", "s2");

      await r().pfmerge("res", "foo", "bar");
    }).rejects.toThrow(CannotDistribute);
  });

  it("pfcount multiple keys diff nodes", async () => {
    await expect(async () => {
      await r().pfadd("foo", "s1");
      await r().pfadd("bar", "s2");

      expect(await r().pfcount("res", "foo", "bar")).toBeTruthy();
    }).rejects.toThrow(CannotDistribute);
  });
});
