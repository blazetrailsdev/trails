/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from "vitest";
import { InvalidTransition } from "../../lib/aasm.js";
import { ProcessWithNewDsl } from "../models/process-with-new-dsl.js";
import "../test-helper.js";

describe("AASM::InvalidTransition", () => {
  it("should not be lazy detecting originating state", async () => {
    const process: any = new ProcessWithNewDsl();
    const stop = process.stopBang();
    await expect(stop).rejects.toThrow(InvalidTransition);
    const err = await stop.catch((e: unknown) => e);
    await process.start();
    expect(err.message).toBe("Event 'stop' cannot transition from 'sleeping'.");
  });
});
