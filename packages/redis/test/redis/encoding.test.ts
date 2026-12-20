import { bytes } from "@blazetrails/ruby-compat/string/bytes";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestEncoding", () => {
  const t = new Client();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("returns properly encoded strings", async () => {
    await r().set("foo", "שלום");

    expect(`Shalom ${await r().get("foo")}`).toBe("Shalom שלום");

    await r().set("bar", new Uint8Array([0xff]));
    const bytesReply = await r().get("bar");
    expect(bytes(bytesReply as string)).toEqual([0xff]);
  });
});
