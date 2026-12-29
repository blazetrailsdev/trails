/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { describe, expect, it } from "vitest";
import { AASM, InvalidTransition } from "../../lib/aasm.js";
import { Example } from "../support/example.js";
import "../test-helper.js";

describe("testing the README examples", () => {
  it("Usage", async () => {
    class Job extends Example {
      static {
        include(this, AASM);

        this.aasm((aasm) => {
          aasm.state("sleeping", { initial: true });
          aasm.state("running", "cleaning");

          aasm.event("run", (event) => {
            event.transitions({ from: "sleeping", to: "running" });
          });

          aasm.event("clean", (event) => {
            event.transitions({ from: "running", to: "cleaning" });
          });

          aasm.event("sleep", (event) => {
            event.transitions({ from: ["running", "cleaning"], to: "sleeping" });
          });
        });
      }
    }

    const job: any = new Job();

    expect(job.isSleeping()).toBe(true);
    expect(await job.mayRun()).toBe(true);

    await job.run();

    expect(job.isRunning()).toBe(true);
    expect(job.isSleeping()).toBe(false);
    expect(await job.mayRun()).toBe(false);

    await expect(job.run()).rejects.toThrow(InvalidTransition);
  });
});
