import { include } from "@blazetrails/ruby-compat/include";
import { describe, expect, it } from "vitest";
import { AASM, InvalidTransition, type AASMClass, type AASMMethods } from "../../lib/aasm.js";
import "../test-helper.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface Job extends AASMMethods<{ state: "sleeping" | "running"; event: "run" }> {}
class Job {
  declare static aasm: AASMClass["aasm"];

  constructor(readonly refusedBy: string) {}

  static {
    include(this, AASM);
    this.aasm((aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running");
      aasm.event("run", (event) => {
        event.transitions({
          from: "sleeping",
          to: "running",
          guards: ["hasFuel", "hasCapacity"],
        });
      });
    });
  }

  async hasFuel(): Promise<boolean> {
    await new Promise((resolve) => setTimeout(resolve, 1));
    return this.refusedBy !== "hasFuel";
  }

  async hasCapacity(): Promise<boolean> {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return this.refusedBy !== "hasCapacity";
  }
}

describe("records whose events overlap", () => {
  it("reports each record's own failed guards", async () => {
    const refuse = async (guard: string): Promise<readonly unknown[]> => {
      const error = await new Job(guard).run().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(InvalidTransition);
      return (error as InvalidTransition).failures;
    };
    expect(await Promise.all([refuse("hasCapacity"), refuse("hasFuel")])).toEqual([
      ["hasCapacity"],
      ["hasFuel"],
    ]);
  });
});
