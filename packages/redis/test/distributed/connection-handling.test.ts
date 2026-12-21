import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedConnectionHandling", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("ping", async () => {
    expect(await r().ping()).toEqual(["PONG"]);
  });

  it("select", async () => {
    await r().set("foo", "bar");

    await r().select(14);
    expect(await r().get("foo")).toBeNull();

    await r().select(15);

    expect(await r().get("foo")).toBe("bar");
  });
});
