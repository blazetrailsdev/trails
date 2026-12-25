import { beforeEach, chai, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { assertRaises } from "../../support/assertions.js";
import {
  assertSmEventTriggers,
  assertSmImmediateExecution,
  assertSmNoRefusal,
  assertSmParallelRefused,
  assertSmRaisesRefusal,
  assertSmRefusal,
  assertSmRefused,
  assertSmState,
  assertSmSyncExecution,
  assertSmTransition,
  expectNoRefusal,
  expectParallelRefused,
  expectRefusal,
  expectToBeRefused,
  expectToRaiseRefusal,
  refuteSmRefusal,
} from "@blazetrails/state-machines/test-helper";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { InvalidParallelTransition, InvalidTransition } from "@blazetrails/state-machines/error";
import { Transition } from "@blazetrails/state-machines/transition";
import { newClass } from "../../support/new-class.js";

describe("RefusalAssertionsTest", () => {
  class Shuttle {
    [key: string]: any;
    fuelled: any = null;
    abortLaunch: any = null;
    saveResult: any = null;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine(
        "state",
        { initial: "grounded", action: "save" },
        (machine: any) => {
          machine.beforeTransition({ on: "launch" }, (shuttle: any) => {
            if (shuttle.abortLaunch) {
              kernelThrow(":halt");
            }
          });
          machine.event("launch", (event: any) =>
            event.transition({ grounded: "flying" }, { if: "fuelled" }),
          );
          machine.event("land", (event: any) => event.transition({ flying: "grounded" }));
        },
      );
      (this as any).stateMachine(
        "beacon_state",
        { initial: "dark", namespace: "beacon" },
        (machine: any) => {
          machine.event("enable", (event: any) => event.transition({ dark: "lit" }));
          machine.event("disable", (event: any) => event.transition({ lit: "dark" }));
        },
      );
    }
    constructor() {
      this.fuelled = true;
      this.saveResult = true;
      this.initializeStateMachines?.();
    }
    save() {
      return this.saveResult;
    }
  }
  class SlowShuttle {
    [key: string]: any;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("state", { initial: "grounded" }, (machine: any) => {
        machine.beforeTransition(
          { on: "launch" },
          () => new Promise((resolve) => setTimeout(resolve, 20)),
        );
        machine.event("launch", (event: any) => event.transition({ grounded: "flying" }));
      });
    }
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  let shuttle: any;
  async function assertAssertionFails(pattern: any, block: any) {
    const error: any = await assertRaises(chai.AssertionError, () => block());
    expect(error.message).toMatch(pattern);
    return error;
  }

  beforeEach(() => {
    shuttle = new Shuttle();
  });

  it("refused passes for any reason and returns it", async () => {
    expect(await assertSmRefused(shuttle, "land")).toEqual("noTransition");
  });

  it("refused checks no transition", async () => {
    await assertSmRefused(shuttle, "land", "noTransition");
  });

  it("refused checks guard", async () => {
    shuttle.fuelled = false;
    await assertSmRefused(shuttle, "launch", "guard");
  });

  it("refused checks halted", async () => {
    shuttle.abortLaunch = true;
    await assertSmRefused(shuttle, "launch", "halted");
  });

  it("refused checks action failed and leaves the state alone", async () => {
    shuttle.saveResult = false;
    await assertSmRefused(shuttle, "launch", "actionFailed");
    assertSmState(shuttle, "grounded");
  });

  it("refused fails when the event succeeds", async () => {
    await assertAssertionFails(
      /Expected :launch on state to be refused, but it transitioned :grounded -> :flying/,
      () => assertSmRefused(shuttle, "launch"),
    );
  });

  it("refused fails for another reason", async () => {
    shuttle.fuelled = false;
    await assertAssertionFails(/to be refused for :halted, but was refused for :guard/, () =>
      assertSmRefused(shuttle, "launch", "halted"),
    );
  });

  it("refused uses the custom message", async () => {
    await assertAssertionFails(/shuttle should stay grounded/, () =>
      assertSmRefused(shuttle, "launch", { message: "shuttle should stay grounded" }),
    );
  });

  it("refused rejects an unknown reason", async () => {
    const error: any = await assertRaises(ArgumentError, async () => {
      // @ts-expect-error invalid on purpose
      await assertSmRefused(shuttle, "launch", "gaurd");
    });
    expect(error.message).toEqual(
      "Unknown refusal reason :gaurd. Did you mean :guard? Valid reasons: [:noTransition, :guard, :halted, :actionFailed, :contended]",
    );
  });

  it("refused validates the reason before firing", async () => {
    await expect(
      (async () => {
        // @ts-expect-error invalid on purpose
        await assertSmRefused(shuttle, "launch", "gaurd");
      })(),
    ).rejects.toThrow(ArgumentError);
    assertSmState(shuttle, "grounded");
  });

  it("refused rejects an unknown event", async () => {
    const error: any = await assertRaises(ArgumentError, async () => {
      await assertSmRefused(shuttle, "warp");
    });
    expect(error.message).toMatch(/No event :warp found on machine :state/);
  });

  it("refused rejects an unknown machine", async () => {
    const error: any = await assertRaises(ArgumentError, async () => {
      await assertSmRefused(shuttle, "land", { machineName: "hull" });
    });
    expect(error.message).toMatch(/No state machine 'hull' found/);
  });

  it("refused supports namespaced machines by plain or qualified name", async () => {
    await shuttle.enableBeacon();
    await assertSmRefused(shuttle, "enable", "noTransition", { machineName: "beacon_state" });
    await assertSmRefused(shuttle, "enable_beacon", "noTransition", {
      machineName: "beacon_state",
    });
  });

  it("refused fails when a namespaced event succeeds", async () => {
    await assertAssertionFails(/Expected :enable_beacon on beacon_state to be refused/, () =>
      assertSmRefused(shuttle, "enable", { machineName: "beacon_state" }),
    );
  });

  it("refusal reads the recorded reason without firing", async () => {
    await shuttle.land();
    expect(assertSmRefusal(shuttle, "land", "noTransition")).toEqual("noTransition");
    assertSmState(shuttle, "grounded");
  });

  it("refusal fails when nothing was recorded", async () => {
    await assertAssertionFails(/to be refused for :guard, but no refusal was recorded/, () =>
      assertSmRefusal(shuttle, "launch", "guard"),
    );
  });

  it("refusal fails for another reason", async () => {
    await shuttle.land();
    await assertAssertionFails(
      /to be refused for :guard, but it was refused for :noTransition/,
      () => assertSmRefusal(shuttle, "land", "guard"),
    );
  });

  it("refusal rejects an unknown reason", () => {
    expect(() => {
      // @ts-expect-error invalid on purpose
      assertSmRefusal(shuttle, "land", "nope");
    }).toThrow(ArgumentError);
  });

  it("refute refusal passes after a success or no attempt", async () => {
    refuteSmRefusal(shuttle, "launch");
    await shuttle.launch();
    refuteSmRefusal(shuttle, "launch");
  });

  it("refute refusal fails after a refusal", async () => {
    await shuttle.land();
    await assertAssertionFails(
      /Expected no refusal for the last :land on state, but it was refused for :noTransition/,
      () => refuteSmRefusal(shuttle, "land"),
    );
  });

  it("refusal helpers support namespaced machines", async () => {
    await shuttle.disableBeacon();
    assertSmRefusal(shuttle, "disable", "noTransition", { machineName: "beacon_state" });
    assertSmRefusal(shuttle, "disable_beacon", "noTransition", { machineName: "beacon_state" });
    refuteSmRefusal(shuttle, "enable", { machineName: "beacon_state" });
  });

  it("refute refusal fails on a namespaced machine", async () => {
    await shuttle.disableBeacon();
    await assertAssertionFails(/:disable_beacon on beacon_state/, () =>
      refuteSmRefusal(shuttle, "disable", { machineName: "beacon_state" }),
    );
  });

  it("raises refusal returns the error", async () => {
    shuttle.fuelled = false;
    const error: any = await assertSmRaisesRefusal(shuttle, "launch", "guard");
    expect(error).toBeInstanceOf(InvalidTransition);
    expect(error.reason).toEqual("guard");
  });

  it("raises refusal fails when nothing is raised", async () => {
    await assertAssertionFails(
      /Expected launchBang on state to raise StateMachines::InvalidTransition, but nothing was raised/,
      () => assertSmRaisesRefusal(shuttle, "launch", "guard"),
    );
  });

  it("raises refusal fails for another reason", async () => {
    await assertAssertionFails(
      /Expected landBang on state to be refused for :halted, but was refused for :noTransition/,
      () => assertSmRaisesRefusal(shuttle, "land", "halted"),
    );
  });

  it("raises refusal rejects an unknown reason", async () => {
    await expect(
      (async () => {
        // @ts-expect-error invalid on purpose
        await assertSmRaisesRefusal(shuttle, "land", "no_transitions");
      })(),
    ).rejects.toThrow(ArgumentError);
  });

  it("raises refusal supports namespaced machines", async () => {
    await assertSmRaisesRefusal(shuttle, "disable", "noTransition", {
      machineName: "beacon_state",
    });
    await assertAssertionFails(/Expected enableBeaconBang on beacon_state to raise/, () =>
      assertSmRaisesRefusal(shuttle, "enable_beacon", "noTransition", {
        machineName: "beacon_state",
      }),
    );
  });

  it("parallel refused checks the reasons of the culprits only", async () => {
    const error: any = await assertSmParallelRefused(shuttle, ["launch", "disable_beacon"], {
      disable_beacon: "noTransition",
    });
    expect(error).toBeInstanceOf(InvalidParallelTransition);
    expect({ launch: shuttle.stateName, beacon_state: shuttle.beaconStateName }).toEqual({
      launch: "grounded",
      beacon_state: "dark",
    });
  });

  it("parallel refused fails when the events succeed", async () => {
    await assertAssertionFails(
      /Expected fireEvents\(:launch, :enable_beacon\) to be refused, but it returned true/,
      () => assertSmParallelRefused(shuttle, ["launch", "enable_beacon"], { launch: "guard" }),
    );
  });

  it("parallel refused fails for other reasons", async () => {
    shuttle.fuelled = false;
    await assertAssertionFails(
      /to be refused for \{launch: :halted\}, but was refused for \{launch: :guard\}/,
      () => assertSmParallelRefused(shuttle, ["launch", "enable_beacon"], { launch: "halted" }),
    );
  });

  it("parallel refused rejects unknown reasons", async () => {
    const error: any = await assertRaises(ArgumentError, async () => {
      await assertSmParallelRefused(shuttle, ["launch", "disable_beacon"], {
        // @ts-expect-error invalid on purpose
        disable_beacon: "typo",
      });
    });
    expect(error.message).toMatch(/Unknown refusal reason :typo/);
  });

  it("parallel refused rejects non hash expectations", async () => {
    const error: any = await assertRaises(ArgumentError, async () => {
      // @ts-expect-error invalid on purpose
      await assertSmParallelRefused(shuttle, ["launch", "disable_beacon"], "noTransition");
    });
    expect(error.message).toMatch(/must be a Hash/);
  });

  it("rspec style aliases", async () => {
    await expectToBeRefused(shuttle, "land", "noTransition");
    expectRefusal(shuttle, "land", "noTransition");
    expectNoRefusal(shuttle, "launch");
    await expectToRaiseRefusal(shuttle, "land", "noTransition");
    await expectParallelRefused(shuttle, ["launch", "disable_beacon"], {
      disable_beacon: "noTransition",
    });
    assertSmNoRefusal(shuttle, "launch");
  });

  it("sync execution accepts the returned transition", async () => {
    expect(await new Shuttle().launch()).toBeInstanceOf(Transition);
    await assertSmSyncExecution(shuttle, "launch", "flying");
  });

  it("transition helpers accept the returned transition", async () => {
    await assertSmTransition(shuttle, "launch", "flying");
    await assertSmEventTriggers(shuttle, "land");
    await assertSmImmediateExecution(shuttle, "launch");
  });

  it("immediate execution ignores how long the event took", async () => {
    await assertSmImmediateExecution(new SlowShuttle(), "launch");
  });

  it("immediate execution fails for an event returning something to wait on", async () => {
    const pending: any = newClass();
    shuttle["launchBang"] = function (this: any) {
      this.state = "flying";
      return new pending();
    };
    await assertAssertionFails(/to return the performed transition, but it returned #<Class/, () =>
      assertSmImmediateExecution(shuttle, "launch"),
    );
  });

  it("immediate execution fails when the state has not changed on return", async () => {
    shuttle["launchBang"] = async function (this: any) {
      return await this.launchTransition();
    };
    await assertAssertionFails(/should change state before returning/, () =>
      assertSmImmediateExecution(shuttle, "launch"),
    );
  });
});
