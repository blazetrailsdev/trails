import { CommandError } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestUnknownCommands", () => {
  const t = new Client();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("should try to work", async () => {
    await expect(
      (
        r() as unknown as { notYetImplementedCommand(): Promise<unknown> }
      ).notYetImplementedCommand(),
    ).rejects.toThrow(CommandError);
  });
});
