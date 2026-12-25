import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { IOError } from "@blazetrails/ruby-compat/io-error";
import { classModule, extend, rbObjClone, rbObjDup } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { assertRaises, raise } from "../support/assertions.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Transition } from "@blazetrails/state-machines/transition";
import { InvalidParallelTransition, InvalidTransition } from "@blazetrails/state-machines/error";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";

describe("RefusalReasonsTest", () => {
  class Persisted {
    [key: string]: any;
    saveResult: any = null;
    static {
      extend(this, MacroMethods);
    }
    constructor() {
      this.initializeStateMachines?.();
    }
    save() {
      return this.saveResult;
    }
  }
  class Rocket extends Persisted {
    fuelled: any = null;
    abortLaunch: any = null;
    jamHatch: any = null;
    failScan: any = null;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine(
        "state",
        { initial: "grounded", action: "save" },
        (machine: any) => {
          machine.beforeTransition({ on: "launch" }, (rocket: any) => {
            if (rocket.abortLaunch) {
              kernelThrow(":halt");
            }
          });
          machine.aroundTransition(
            { on: "open_hatch" },
            async (rocket: any, _transition: any, block: any) => {
              if (!rocket.jamHatch) {
                return await block();
              }
            },
          );
          machine.event("launch", (event: any) =>
            event.transition({ grounded: "flying" }, { if: "fuelled" }),
          );
          machine.event("land", (event: any) => event.transition({ flying: "grounded" }));
          machine.event("open_hatch", (event: any) => event.transition({ grounded: event.same }));
        },
      );
      (this as any).stateMachine(
        "scanner",
        { initial: "standby", action: "save" },
        (machine: any) => {
          machine.beforeTransition({ on: "scan" }, (rocket: any) => {
            if (rocket.failScan) {
              kernelThrow(":halt");
            }
          });
          machine.event("scan", (event: any) => event.transition({ standby: "sweeping" }));
          machine.event("stop_scan", (event: any) => event.transition({ sweeping: "standby" }));
        },
      );
    }
    constructor() {
      super();
      this.fuelled = true;
      this.saveResult = true;
    }
  }
  class Probe {
    [key: string]: any;
    transmitResult: any = null;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine(
        "state",
        { initial: "docked", action: "transmit" },
        (machine: any) =>
          machine.event("undock", (event: any) => event.transition({ docked: "drifting" })),
      );
    }
    constructor() {
      this.initializeStateMachines?.();
    }
    transmit() {
      if (this.transmitResult === "raise") {
        raise(new IOError("antenna down"));
      }
      return this.transmitResult;
    }
  }
  class Drone {
    [key: string]: any;
    groundedByRules: any = null;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("state", { initial: "idle" }, (machine: any) => {
        machine.beforeTransition({ on: "hover" }, (drone: any) => {
          if (drone.groundedByRules) {
            kernelThrow(":halt");
          }
        });
        machine.event("hover", (event: any) => event.transition({ idle: "hovering" }));
        machine.event("ascend", (event: any) =>
          event.transition({ hovering: "climbing" }, { unless: (_drone: any) => true }),
        );
      });
    }
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  class ClaimingMachine {
    static readonly [classModule] = true;
    claimsTransitions() {
      return true;
    }
  }

  class Satellite {
    [key: string]: any;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("orbit", { initial: "parked" }, (machine: any) => {
        extend(machine, ClaimingMachine);
        machine.event("launch", (event: any) => event.transition({ parked: "cruising" }));
      });
    }
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  let rocket: any;

  beforeEach(() => {
    rocket = new Rocket();
  });

  it("should have no refusal before any attempt", () => {
    expect(rocket.launchRefusal).toBeNull();
  });

  it("should report no transition", async () => {
    expect(await rocket.land()).toBeFalsy();
    expect(rocket.landRefusal).toEqual("noTransition");
    expect(rocket.launchRefusal).toBeNull();
  });

  it("should report guard", async () => {
    rocket.fuelled = false;
    expect(await rocket.launch()).toBeFalsy();
    expect(rocket.launchRefusal).toEqual("guard");
  });

  it("should report guard for unless conditions", async () => {
    const drone: any = new Drone();
    await drone.hover();
    expect(await drone.ascend()).toBeFalsy();
    expect(drone.ascendRefusal).toEqual("guard");
  });

  it("should report no transition rather than guard when no branch leaves the state", async () => {
    rocket.fuelled = false;
    await rocket.launch();
    rocket.state = "flying";
    expect(await rocket.launch()).toBeFalsy();
    expect(rocket.launchRefusal).toEqual("noTransition");
  });

  it("should not evaluate guards again to find the reason", async () => {
    let calls: any = 0;
    const klass: any = class {
      [key: string]: any;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "parked" }, (machine: any) =>
          machine.event("ignite", (event: any) =>
            event.transition({ parked: "idling" }, { if: (_object: any) => (calls += 1) && false }),
          ),
        );
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    const object: any = new klass();
    await object.ignite();
    expect(calls).toEqual(1);
    expect(object.igniteRefusal).toEqual("guard");
  });

  it("should report halted by before callback", async () => {
    rocket.abortLaunch = true;
    expect(await rocket.launch()).toBeFalsy();
    expect(rocket.launchRefusal).toEqual("halted");
    expect(rocket.state).toEqual("grounded");
  });

  it("should report halted by around callback that does not yield", async () => {
    rocket.jamHatch = true;
    expect(await rocket.openHatch()).toBeFalsy();
    expect(rocket.openHatchRefusal).toEqual("halted");
  });

  it("should report halted without an action", async () => {
    const drone: any = new Drone();
    drone.groundedByRules = true;
    expect(await drone.hover()).toBeFalsy();
    expect(drone.hoverRefusal).toEqual("halted");
  });

  it("should report action failed through an action hook", async () => {
    rocket.saveResult = false;
    expect(await rocket.launch()).toBeFalsy();
    expect(rocket.launchRefusal).toEqual("actionFailed");
    expect(rocket.state).toEqual("grounded");
  });

  it("should report action failed without an action hook", async () => {
    const probe: any = new Probe();
    probe.transmitResult = false;
    expect(await probe.undock()).toBeFalsy();
    expect(probe.undockRefusal).toEqual("actionFailed");
  });

  it("should report action failed when the action raises", async () => {
    const probe: any = new Probe();
    probe.transmitResult = "raise";
    await expect(
      (async () => {
        await probe.undock();
      })(),
    ).rejects.toThrow(IOError);
    expect(probe.undockRefusal).toEqual("actionFailed");
    expect(probe.state).toEqual("docked");
  });

  it("should not report a callback exception as a refusal", async () => {
    const klass: any = class {
      [key: string]: any;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "idle" }, (machine: any) => {
          machine.beforeTransition(() => raise(new ArgumentError()));
          machine.event("hover", (event: any) => event.transition({ idle: "hovering" }));
        });
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    const drone: any = new klass();
    await expect(
      (async () => {
        await drone.hover();
      })(),
    ).rejects.toThrow(ArgumentError);
    expect(drone.hoverRefusal).toBeNull();
  });

  it("should report contended when the state moves before the claim", async () => {
    const satellite: any = new Satellite();
    const transition: any = await satellite.launchTransition();
    satellite.orbit = "cruising";
    expect(await transition.perform()).toBeFalsy();
    expect(transition.refusal).toEqual("contended");
    expect(satellite.launchRefusal).toEqual("contended");
  });

  it("should return false on refusal", async () => {
    rocket.fuelled = false;
    expect(await rocket.launch()).toBe(false);
  });

  it("should return the transition on success", async () => {
    const transition: any = await rocket.launch();
    expect(transition).toBeInstanceOf(Transition);
    expect(transition.event).toEqual("launch");
    expect(transition.to).toEqual("flying");
  });

  it("should clear the refusal after success", async () => {
    rocket.fuelled = false;
    await rocket.launch();
    rocket.fuelled = true;
    expect(await rocket.launch()).toBeTruthy();
    expect(rocket.launchRefusal).toBeNull();
  });

  it("should replace the refusal on each attempt", async () => {
    rocket.fuelled = false;
    await rocket.launch();
    rocket.fuelled = true;
    rocket.abortLaunch = true;
    await rocket.launch();
    expect(rocket.launchRefusal).toEqual("halted");
  });

  it("should keep refusals per event", async () => {
    await rocket.land();
    rocket.fuelled = false;
    await rocket.launch();
    expect(rocket.landRefusal).toEqual("noTransition");
    expect(rocket.launchRefusal).toEqual("guard");
  });

  it("should keep refusals per object", async () => {
    const other: any = new Rocket();
    await rocket.land();
    expect(other.landRefusal).toBeNull();
  });

  it("should report through the generic event helper", async () => {
    expect(await rocket.fireStateEvent("land")).toBeFalsy();
    expect(rocket.landRefusal).toEqual("noTransition");
  });

  it("should report through the event api", async () => {
    await rocket.land();
    expect((Rocket as any).stateMachine().events.get("land").refusal(rocket)).toEqual(
      "noTransition",
    );
  });

  it("should report on a transition performed directly", async () => {
    rocket.abortLaunch = true;
    const transition: any = await rocket.launchTransition();
    expect(await transition.perform()).toBeFalsy();
    expect(transition.refusal).toEqual("halted");
    expect(rocket.launchRefusal).toEqual("halted");
  });

  it("should report through event attributes", async () => {
    rocket.abortLaunch = true;
    rocket.stateEvent = "launch";
    expect(await rocket.save()).toBeFalsy();
    expect(rocket.launchRefusal).toEqual("halted");
  });

  it("should report invalid event attributes", async () => {
    rocket.stateEvent = "land";
    expect(await rocket.save()).toBeFalsy();
    expect(rocket.landRefusal).toEqual("noTransition");
  });

  it("should carry no transition on bang", async () => {
    const error: any = await assertRaises(InvalidTransition, async () => {
      await rocket.landBang();
    });
    expect(error.reason).toEqual("noTransition");
  });

  it("should carry guard on bang", async () => {
    rocket.fuelled = false;
    const error: any = await assertRaises(InvalidTransition, async () => {
      await rocket.launchBang();
    });
    expect(error.reason).toEqual("guard");
  });

  it("should carry halted on bang", async () => {
    rocket.abortLaunch = true;
    const error: any = await assertRaises(InvalidTransition, async () => {
      await rocket.launchBang();
    });
    expect(error.reason).toEqual("halted");
  });

  it("should carry action failed on bang", async () => {
    rocket.saveResult = false;
    const error: any = await assertRaises(InvalidTransition, async () => {
      await rocket.launchBang();
    });
    expect(error.reason).toEqual("actionFailed");
  });

  it("should report only the event without a transition in parallel", async () => {
    expect(await rocket.fireEvents("launch", "stop_scan")).toBeFalsy();
    expect(rocket.launchRefusal).toBeNull();
    expect(rocket.stopScanRefusal).toEqual("noTransition");
  });

  it("should report only the halting event in parallel", async () => {
    rocket.failScan = true;
    expect(await rocket.fireEvents("launch", "scan")).toBeFalsy();
    expect(rocket.launchRefusal).toBeNull();
    expect(rocket.scanRefusal).toEqual("halted");
  });

  it("should report the halting event in parallel whatever its position", async () => {
    rocket.abortLaunch = true;
    expect(await rocket.fireEvents("launch", "scan")).toBeFalsy();
    expect(rocket.launchRefusal).toEqual("halted");
    expect(rocket.scanRefusal).toBeNull();
  });

  it("should report action failed for every event in parallel", async () => {
    rocket.saveResult = false;
    expect(await rocket.fireEvents("launch", "scan")).toBeFalsy();
    expect(rocket.launchRefusal).toEqual("actionFailed");
    expect(rocket.scanRefusal).toEqual("actionFailed");
  });

  it("should clear parallel refusals after success", async () => {
    rocket.saveResult = false;
    await rocket.fireEvents("launch", "scan");
    rocket.saveResult = true;
    expect(await rocket.fireEvents("launch", "scan")).toBeTruthy();
    expect(rocket.launchRefusal).toBeNull();
    expect(rocket.scanRefusal).toBeNull();
  });

  it("should carry parallel reasons on bang", async () => {
    rocket.fuelled = false;
    const error: any = await assertRaises(InvalidParallelTransition, async () => {
      await rocket.fireEventsBang("launch", "stop_scan");
    });
    expect(error.reasons).toEqual({ launch: "guard", stop_scan: "noTransition" });
  });

  it("should leave bystanders out of parallel reasons on bang", async () => {
    rocket.failScan = true;
    const error: any = await assertRaises(InvalidParallelTransition, async () => {
      await rocket.fireEventsBang("launch", "scan");
    });
    expect(error.reasons).toEqual({ scan: "halted" });
  });

  it("should clear the refusal when an after callback raises on success", async () => {
    const klass: any = class extends Probe {
      explode: any = null;
      static {
        (this as any).stateMachine().afterTransition({ on: "undock" }, (probe: any) => {
          if (probe.explode) {
            return raise(new ArgumentError());
          }
        });
      }
    };
    const probe: any = new klass();
    probe.transmitResult = false;
    await probe.undock();
    probe.transmitResult = true;
    probe.explode = true;
    await expect(
      (async () => {
        await probe.undock();
      })(),
    ).rejects.toThrow(ArgumentError);
    expect(probe.state).toEqual("drifting");
    expect(probe.undockRefusal).toBeNull();
  });

  it("should clear the refusal when a before callback raises after a halt", async () => {
    const klass: any = class {
      [key: string]: any;
      halt: any = null;
      explode: any = null;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "idle" }, (machine: any) => {
          machine.beforeTransition((drone: any) => {
            if (drone.halt) {
              kernelThrow(":halt");
            }
          });
          machine.beforeTransition((drone: any) => {
            if (drone.explode) {
              return raise(new ArgumentError());
            }
          });
          machine.event("hover", (event: any) => event.transition({ idle: "hovering" }));
        });
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    const drone: any = new klass();
    drone.halt = true;
    await drone.hover();
    drone.halt = false;
    drone.explode = true;
    await expect(
      (async () => {
        await drone.hover();
      })(),
    ).rejects.toThrow(ArgumentError);
    expect(drone.hoverRefusal).toBeNull();
  });

  it("should clear the refusal when a guard raises", async () => {
    const klass: any = class {
      [key: string]: any;
      explode: any = null;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "idle" }, (machine: any) =>
          machine.event("hover", (event: any) =>
            event.transition(
              { idle: "hovering" },
              {
                if: (drone: any) => {
                  if (drone.explode) {
                    return raise(new ArgumentError());
                  } else {
                    return false;
                  }
                },
              },
            ),
          ),
        );
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    const drone: any = new klass();
    await drone.hover();
    drone.explode = true;
    await expect(
      (async () => {
        await drone.hover();
      })(),
    ).rejects.toThrow(ArgumentError);
    expect(drone.hoverRefusal).toBeNull();
  });

  it("should start a dup without refusals", async () => {
    await rocket.land();
    const copy: any = rbObjDup(rocket);
    expect(copy.landRefusal).toBeNull();
    copy.state = "flying";
    await copy.land();
    expect(rocket.landRefusal).toEqual("noTransition");
  });

  it("should start a clone without refusals", async () => {
    await rocket.land();
    const copy: any = rbObjClone(rocket);
    copy.fuelled = false;
    await copy.launch();
    expect(copy.landRefusal).toBeNull();
    expect(rocket.launchRefusal).toBeNull();
  });

  it("should start a copy without refusals through a user defined initialize copy", async () => {
    const klass: any = class extends Rocket {
      copied: any = null;
      initializeCopy(orig: any) {
        super.initializeCopy(orig);
        return (this.copied = true);
      }
    };
    const rocket: any = new klass();
    await rocket.land();
    const copy: any = rbObjDup(rocket);
    expect(copy.copied).toBeTruthy();
    expect(copy.landRefusal).toBeNull();
    expect(rocket.landRefusal).toEqual("noTransition");
  });

  it("should keep a frozen clone frozen", async () => {
    await rocket.land();
    const copy: any = rbObjClone(Object.freeze(rocket));
    expect(Object.isFrozen(copy)).toBeTruthy();
    expect(copy.landRefusal).toBeNull();
  });

  it("should refuse on a frozen object without recording a reason", async () => {
    const drone: any = Object.freeze(new Drone());
    expect(await drone.ascend()).toBe(false);
    expect(drone.ascendRefusal).toBeNull();
  });

  it("should report no reason once the object is frozen", async () => {
    const drone: any = new Drone();
    await drone.ascend();
    Object.freeze(drone);
    expect(await drone.ascend()).toBe(false);
    expect(drone.ascendRefusal).toBeNull();
  });

  it("should report contended only on the contended transition in parallel", async () => {
    const klass: any = class {
      [key: string]: any;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine("orbit", { initial: "parked" }, (machine: any) => {
          extend(machine, ClaimingMachine);
          machine.event("launch", (event: any) => event.transition({ parked: "cruising" }));
        });
        (this as any).stateMachine(
          "beacon",
          { initial: "off", namespace: "beacon" },
          (machine: any) => machine.event("light", (event: any) => event.transition({ off: "on" })),
        );
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    const satellite: any = new klass();
    const launch: any = await satellite.launchTransition();
    const light: any = await satellite.lightBeaconTransition();
    satellite.orbit = "cruising";
    expect(await new TransitionCollection([launch, light]).perform()).toBeFalsy();
    expect([launch.refusal, light.refusal]).toEqual(["contended", null]);
    expect([satellite.launchRefusal, satellite.lightBeaconRefusal]).toEqual(["contended", null]);
  });

  it("should not lose a refusal recorded concurrently with the first one", async () => {
    const klass: any = class {
      [key: string]: any;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "idle" }, (machine: any) => {
          machine.event("land", (event: any) => event.transition({ flying: "idle" }));
          machine.event("dock", (event: any) => event.transition({ drifting: "idle" }));
        });
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    const drone: any = new klass();
    await Promise.all([drone.land(), drone.dock()]);
    expect(drone.landRefusal).toEqual("noTransition");
    expect(drone.dockRefusal).toEqual("noTransition");
  });

  it("should carry the reason of a nested collection that halted", async () => {
    rocket.failScan = true;
    rocket.scannerEvent = "scan";
    expect(await rocket.launch()).toBeFalsy();
    expect(rocket.launchRefusal).toEqual("halted");
    expect(rocket.scanRefusal).toEqual("halted");
  });

  it("should carry the reason of a nested collection that halted on bang", async () => {
    rocket.failScan = true;
    rocket.scannerEvent = "scan";
    const error: any = await assertRaises(InvalidTransition, async () => {
      await rocket.launchBang();
    });
    expect(error.reason).toEqual("halted");
  });

  it("should carry the reason of an invalid nested event attribute", async () => {
    rocket.scannerEvent = "stop_scan";
    expect(await rocket.launch()).toBeFalsy();
    expect(rocket.launchRefusal).toEqual("noTransition");
    expect(rocket.stopScanRefusal).toEqual("noTransition");
  });
});
