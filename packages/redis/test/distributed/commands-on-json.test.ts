import { CannotDistribute } from "@blazetrails/redis";
import { DistributedModules } from "../helper.js";
import { Json } from "../lint/json.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestDistributedCommandsOnJson", () => {
  const t = new DistributedModules();
  const r = () => t.r;
  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Json(t);
  it("mset cannot be distributed", async () => {
    await expect(async () => {
      await r().jsonMset("doc1", "$", { a: 1 }, "doc2", "$", { b: 2 });
    }).rejects.toThrow(CannotDistribute);
  });
});
