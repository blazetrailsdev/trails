import { CannotDistribute } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed } from "../helper.js";
import { Lists } from "../lint/lists.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedCommandsOnLists", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Lists(t, [
    "lmove",
    "lmovem",
    "lmovem count obo",
    "lmovem count bulk",
    "lmovem exactly",
    "lmovem argument errors",
    "rpoplpush",
  ]);

  it("lmove", () =>
    t.targetVersion("6.2", async () => {
      await expect(async () => {
        await r().lmove("foo", "bar", "LEFT", "RIGHT");
      }).rejects.toThrow(CannotDistribute);
    }));

  it("lmovem", () =>
    t.targetVersion("8.9", async () => {
      await expect(async () => {
        await r().lmovem("foo", "bar", "LEFT", "RIGHT");
      }).rejects.toThrow(CannotDistribute);
    }));

  it("lmovem count obo", () =>
    t.targetVersion("8.9", async () => {
      await expect(async () => {
        await r().lmovem("foo", "bar", "LEFT", "LEFT", { count: 3, order: "OBO" });
      }).rejects.toThrow(CannotDistribute);
    }));

  it("lmovem count bulk", () =>
    t.targetVersion("8.9", async () => {
      await expect(async () => {
        await r().lmovem("foo", "bar", "LEFT", "LEFT", { count: 3, order: "BULK" });
      }).rejects.toThrow(CannotDistribute);
    }));

  it("lmovem exactly", () =>
    t.targetVersion("8.9", async () => {
      await expect(async () => {
        await r().lmovem("foo", "bar", "LEFT", "RIGHT", { exactly: 2, order: "BULK" });
      }).rejects.toThrow(CannotDistribute);
    }));

  it("lmovem argument errors", () =>
    t.targetVersion("8.9", async () => {
      await expect(async () => {
        await r().lmovem("foo", "bar", "LEFT", "RIGHT", { count: 1, order: "BULK" });
      }).rejects.toThrow(CannotDistribute);
    }));

  it("lmovem with key tags", () =>
    t.targetVersion("8.9", async () => {
      await r().rpush("{tag}foo", ["1", "2", "3"]);

      expect(
        await r().lmovem("{tag}foo", "{tag}bar", "LEFT", "RIGHT", { count: 2, order: "BULK" }),
      ).toEqual(["1", "2"]);
      expect(await r().lrange("{tag}bar", 0, -1)).toEqual(["1", "2"]);
    }));

  it("rpoplpush", async () => {
    await expect(async () => {
      await r().rpoplpush("foo", "bar");
    }).rejects.toThrow(CannotDistribute);
  });

  it("brpoplpush", async () => {
    await expect(async () => {
      await r().brpoplpush("foo", "bar", { timeout: 1 });
    }).rejects.toThrow(CannotDistribute);
  });
});
