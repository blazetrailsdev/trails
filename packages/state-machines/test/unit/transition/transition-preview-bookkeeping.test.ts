import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { raise } from "../../support/assertions.js";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { Machine } from "@blazetrails/state-machines/machine";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";

describe("TransitionPreviewBookkeepingTest", () => {
  const OUTCOMES = Object.freeze(["succeeded", "failed", "halted", "raised"]);
  let klass: any;
  let machine: any;
  let log: any;
  async function newTransition() {
    const object: any = new klass();
    return [object, await machine.events.get("ignite").transitionFor(object)];
  }
  async function attempt(object: any, transition: any, outcome: any, { preview }: any) {
    try {
      object.halt = outcome === "halted";
      return await transition.runCallbacks({ after: !preview }, () => {
        log.push(preview ? "validate" : "action");
        if (outcome === "raised") {
          raise(new RuntimeError("action"));
        }
        return { success: outcome !== "failed" };
      });
    } catch (error) {
      if (!(error instanceof RuntimeError)) throw error;
      return log.push("raised");
    } finally {
      object.halt = false;
    }
  }
  async function reuse(transition: any) {
    return await new TransitionCollection([transition]).perform(() => {
      log.push("action");
      return true;
    });
  }
  async function fullRunThenReuse(object: any, transition: any, outcome: any) {
    log.length = 0;
    await attempt(object, transition, outcome, { preview: false });
    const full: any = rbObjDup(log);
    log.length = 0;
    await reuse(transition);
    return [full, rbObjDup(log)];
  }
  async function neverPreviewed(outcome: any) {
    // @ts-expect-error invalid on purpose
    return await fullRunThenReuse(...(await newTransition()), outcome);
  }
  async function haltingPreview() {
    const [object, transition]: any = await newTransition();
    object.halt = true;
    return [transition, await transition.runCallbacks({ after: false }, () => ({ success: true }))];
  }

  beforeEach(() => {
    let localLog: any;
    log = localLog = [];
    klass = class {
      [key: string]: any;
      halt: any = null;
      raiseAround: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, { initial: "parked" }, (machine: any) => {
      machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
      machine.beforeTransition((object: any) => {
        localLog.push("before");
        if (object.halt) {
          kernelThrow(":halt");
        }
      });
      machine.aroundTransition(async (object: any, _transition: any, block: any) => {
        localLog.push("around");
        if (object.raiseAround) {
          object.raiseAround = false;
          raise(new RuntimeError("around"));
        }
        return await block();
      });
      machine.afterTransition(() => localLog.push("after"));
      machine.afterFailure(() => localLog.push("failure"));
    });
  });

  it("unsuccessful previews leave no trace", async () => {
    for (const [previewOutcome, runOutcome] of OUTCOMES.filter(
      (outcome) => outcome !== "succeeded",
    ).flatMap((outcome) => OUTCOMES.map((other) => [outcome, other]))) {
      const [object, transition]: any = await newTransition();
      await attempt(object, transition, previewOutcome, { preview: true });
      expect(transition.isPreviewed()).toBeFalsy();
      expect(
        await fullRunThenReuse(object, transition, runOutcome),
        `${previewOutcome} preview, ${runOutcome} run`,
      ).toEqualRuby(await neverPreviewed(runOutcome));
    }
  });

  it("full runs end successful previews", async () => {
    for (const runOutcome of OUTCOMES) {
      const [object, transition]: any = await newTransition();
      await attempt(object, transition, "succeeded", { preview: true });
      const [_full, reused]: any = await fullRunThenReuse(object, transition, runOutcome);
      expect(transition.isPreviewed()).toBeFalsy();
      expect(reused, `${runOutcome} run`).toEqualRuby((await neverPreviewed(runOutcome)).at(-1));
    }
  });

  it("should fail a preview whose before halts", async () => {
    const [_transition, result]: any = await haltingPreview();
    expect(result).toBeFalsy();
    expect(log).toEqual(["before", "failure"]);
  });

  it("should rerun a before that halted the preview", async () => {
    const [transition]: any = await haltingPreview();
    expect(await transition.runCallbacks(() => ({ success: true }))).toBeFalsy();
    expect(log).toEqual(["before", "failure", "before", "failure"]);
  });

  it("should rerun befores after a full run raised", async () => {
    const [object, transition]: any = await newTransition();
    await transition.runCallbacks({ after: false }, () => ({ success: true }));
    object.raiseAround = true;
    await expect(
      (async () => {
        await transition.runCallbacks(() => ({ success: true }));
      })(),
    ).rejects.toThrow(RuntimeError);
    log.length = 0;
    await reuse(transition);
    expect(log).toEqual(["before", "around", "action", "after"]);
  });
});
