import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include } from "@blazetrails/ruby-compat/include";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { describe, expect, it } from "vitest";
import {
  AASM,
  InvalidTransition,
  type AASMBlock,
  type AASMClass,
  type AASMMethods,
  type AASMOptions,
} from "../../lib/aasm.js";
import { Invoker } from "../../lib/core/invoker.js";
import "../test-helper.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface Job extends AASMMethods<{ state: "sleeping" | "running"; event: "run" }> {}
class Job {
  declare static aasm: AASMClass["aasm"];
  log: string[] = [];
}

function job(block: AASMBlock, options: AASMOptions = {}): Job {
  class OwnJob extends Job {
    static {
      include(this, AASM);
      this.aasm(options, block);
    }
  }
  return new OwnJob();
}

const later = async <T>(value: T): Promise<T> => {
  await new Promise((resolve) => setTimeout(resolve, 1));
  return value;
};

describe("asynchronous guards and callbacks", () => {
  it("awaits guards one at a time, in order", async () => {
    const guard = (name: string) => async (job: Job) => {
      job.log.push(`${name} starts`);
      await later(null);
      job.log.push(`${name} ends`);
      return true;
    };
    const subject = job((aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running");
      aasm.event("run", { guards: [guard("first"), guard("second")] }, (event) => {
        event.transitions({ from: "sleeping", to: "running", guard: guard("third") });
      });
    });
    expect(await subject.mayRun()).toBe(true);
    expect(subject.log).toEqual([
      "first starts",
      "first ends",
      "second starts",
      "second ends",
      "third starts",
      "third ends",
    ]);
  });

  it("refuses the transition when a guard answers a promise of false", async () => {
    const subject = job((aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running");
      aasm.event("run", (event) => {
        event.transitions({ from: "sleeping", to: "running", guard: "hasCapacity" });
      });
    });
    Object.assign(subject, { hasCapacity: () => later(false) });
    expect(await subject.mayRun()).toBe(false);
    const error = await subject.run().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvalidTransition);
    expect((error as InvalidTransition).failures).toEqual(["hasCapacity"]);
    expect(subject.isSleeping()).toBe(true);
  });

  it("answers a synchronous callback's value without a promise", () => {
    expect(new Invoker((_job: object, n: string) => n, {}, ["7"]).invoke()).toBe("7");
    expect(new Invoker((_job: object, n: string) => later(n), {}, ["7"]).invoke()).toBeInstanceOf(
      Promise,
    );
  });

  it.each([
    ["at once", false],
    ["after awaiting", true],
  ])("stops a state's callbacks when one halts the chain %s", async (_when, waits) => {
    const subject = job((aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running", {
        beforeEnter: [
          (job: Job) => job.log.push("first"),
          waits
            ? async () => {
                await later(null);
                kernelThrow(":halt_aasm_chain");
              }
            : () => kernelThrow(":halt_aasm_chain"),
          (job: Job) => job.log.push("never"),
        ],
      });
      aasm.event("run", (event) => event.transitions({ from: "sleeping", to: "running" }));
    });
    expect(await subject.run()).toBe(true);
    expect(subject.log).toEqual(["first"]);
    expect(subject.isRunning()).toBe(true);
  });

  it("passes the error of a rejected callback to the error callback", async () => {
    const subject = job((aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running");
      aasm.event("run", { error: (job: Job, e: Error) => job.log.push(e.message) }, (event) => {
        event.before(async () => {
          await later(null);
          throw new Error("no fuel");
        });
        event.transitions({ from: "sleeping", to: "running" });
      });
    });
    expect(await subject.run()).toBe(false);
    expect(subject.log).toEqual(["no fuel"]);
    expect(subject.isSleeping()).toBe(true);
  });

  it.each(["beforeEnter", "afterEnter"])(
    "raises when the initial state's %s answers a promise, and awaits it on a later entry",
    async (callback) => {
      let isAsync = true;
      const subject = job((aasm) => {
        aasm.state("sleeping", {
          initial: true,
          [callback]: (job: Job) => (isAsync ? later(null).then(() => job.log.push("entered")) : 0),
        });
        aasm.state("running");
        aasm.event("run", (event) => event.transitions({ from: "sleeping", to: "sleeping" }));
      });
      expect(() => subject.isSleeping()).toThrow(
        new ArgumentError(
          `The ${callback} callback of the initial state 'sleeping' returned a promise. ` +
            "An initial state is entered synchronously, so its callbacks cannot be async.",
        ),
      );
      await later(null);

      isAsync = false;
      expect(subject.isSleeping()).toBe(true);
      isAsync = true;
      subject.log = [];
      expect(await subject.run()).toBe(true);
      expect(subject.log).toEqual(["entered"]);
    },
  );
});
