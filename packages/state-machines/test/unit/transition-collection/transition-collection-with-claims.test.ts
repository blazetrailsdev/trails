import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import {
  classModule,
  extend,
  rbCallSuper,
  rbObjClone,
  rbObjDup,
} from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { raise } from "../../support/assertions.js";
import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { TransitionClaim } from "@blazetrails/state-machines/transition-claim";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { rbObjIvarDefined, rbObjIvarGet } from "@blazetrails/ruby-compat/object";
import { Transition } from "@blazetrails/state-machines/transition";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { Thread } from "@blazetrails/ruby-compat/thread";

describe("TransitionCollectionWithClaimsTest", () => {
  const CALLERS = 4;
  const RELEASE_DELAY = 30;
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const FAULT_TAG = "transition_claim_fault";
  class ClaimingMachine {
    static readonly [classModule] = true;
    claimsTransitions() {
      return true;
    }
  }

  const getterOf = (klass: any, name: string): any =>
    Object.getOwnPropertyDescriptor(klass.prototype, name)!.get;
  const setterOf = (klass: any, name: string): any =>
    Object.getOwnPropertyDescriptor(klass.prototype, name)!.set;

  class CargoBay {
    [key: string]: any;
    drops: any = null;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("bay", { initial: "loaded" }, (machine: any) => {
        extend(machine, ClaimingMachine);
        machine.event("release", (event: any) => event.transition({ loaded: "empty" }));
        machine.beforeTransition({ on: "release" }, () => sleep(RELEASE_DELAY));
        machine.afterTransition({ on: "release" }, (bay: any) => (bay.drops += 1));
      });
    }
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  class OpenBay {
    [key: string]: any;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("bay", { initial: "loaded" }, (machine: any) =>
        machine.event("release", (event: any) => event.transition({ loaded: "empty" })),
      );
    }
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  class Satellite {
    [key: string]: any;
    launches: any = null;
    deploys: any = null;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("orbit", { initial: "parked" }, (machine: any) => {
        extend(machine, ClaimingMachine);
        machine.event("launch", (event: any) => event.transition({ parked: "cruising" }));
        machine.beforeTransition({ on: "launch" }, () => sleep(RELEASE_DELAY));
        machine.afterTransition({ on: "launch" }, (satellite: any) => (satellite.launches += 1));
      });
      (this as any).stateMachine("antenna", { initial: "stowed" }, (machine: any) => {
        extend(machine, ClaimingMachine);
        machine.event("deploy", (event: any) => event.transition({ stowed: "extended" }));
        machine.afterTransition({ on: "deploy" }, (satellite: any) => (satellite.deploys += 1));
      });
    }
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  class Rover {
    [key: string]: any;
    armCallbacks: any = null;
    driving: any = null;
    resumeDrive: any = null;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("arm", { initial: "folded" }, (machine: any) => {
        extend(machine, ClaimingMachine);
        machine.event("unfold", (event: any) => event.transition({ folded: "open" }));
        machine.beforeTransition({ on: "unfold" }, (rover: any) => (rover.armCallbacks += 1));
      });
      (this as any).stateMachine("drive", { initial: "idle" }, (machine: any) => {
        extend(machine, ClaimingMachine);
        machine.event("roll", (event: any) => event.transition({ idle: "rolling" }));
        machine.beforeTransition({ on: "roll" }, (rover: any) => {
          rover.driving.resolve("claimed");
          return rover.resumeDrive.promise;
        });
      });
    }
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  class Lander {
    [key: string]: any;
    trail: any = null;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("legs", { initial: "stowed" }, (machine: any) => {
        extend(machine, ClaimingMachine);
        machine.event("extend_legs", (event: any) => event.transition({ stowed: "down" }));
        machine.event("ping", (event: any) =>
          event.transition({ from: event.all, to: event.same }),
        );
        machine.beforeTransition({ on: "extend_legs" }, async (lander: any) => {
          lander.trail.push(lander.legs);
          return lander.trail.push(await lander.ping());
        });
      });
    }
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  class SensorFault extends StandardError {}
  class Probe {
    [key: string]: any;
    fault: any = null;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("alpha", { initial: "ready" }, (machine: any) => {
        extend(machine, ClaimingMachine);
        machine.event("advance_alpha", (event: any) => event.transition({ ready: "done" }));
      });
      (this as any).stateMachine("beta", { initial: "stowed" }, (machine: any) => {
        extend(machine, ClaimingMachine);
        machine.event("advance_beta", (event: any) => event.transition({ stowed: "extended" }));
      });
    }
    constructor() {
      this.initializeStateMachines?.();
    }
    get beta() {
      if (this.fault === "raise") {
        raise(new SensorFault());
      }
      if (this.fault === "throw") {
        kernelThrow(FAULT_TAG);
      }
      return rbCallSuper(this, getterOf(Probe, "beta"));
    }
    set beta(value: any) {
      rbCallSuper(this, setterOf(Probe, "beta"), value);
    }
  }
  class Relay {
    [key: string]: any;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("coil", { initial: "cold" }, (machine: any) => {
        extend(machine, ClaimingMachine);
        machine.event("engage", (event: any) => event.transition({ cold: "live" }));
      });
    }
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  class Airlock {
    [key: string]: any;
    relay: any = null;
    armed: any = null;
    engaged: any = null;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("door", { initial: "sealed" }, (machine: any) => {
        extend(machine, ClaimingMachine);
        machine.event("cycle", (event: any) => event.transition({ sealed: "cycling" }));
      });
    }
    constructor() {
      this.initializeStateMachines?.();
    }
    get door() {
      if (this.armed) {
        this.armed = false;
        this.engaged = this.relay.engage();
      }
      return rbCallSuper(this, getterOf(Airlock, "door"));
    }
    set door(value: any) {
      rbCallSuper(this, setterOf(Airlock, "door"), value);
    }
  }
  let bay: any;
  const callers = Array.from({ length: CALLERS }, (_, index) => index);
  const count = (results: any[], value: any) => results.filter((it) => it === value).length;
  async function releaseCollection() {
    const machine: any = (CargoBay as any).stateMachines.get("bay");
    return new TransitionCollection([await machine.events.get("release").transitionFor(bay)]);
  }
  async function satelliteCollection(satellite: any, { reversed = false }: any = {}) {
    const transitions: any = [
      await (Satellite as any).stateMachines
        .get("orbit")
        .events.get("launch")
        .transitionFor(satellite),
      await (Satellite as any).stateMachines
        .get("antenna")
        .events.get("deploy")
        .transitionFor(satellite),
    ];
    if (reversed) {
      transitions.reverse();
    }
    return new TransitionCollection(transitions);
  }
  async function roverCollection(rover: any, { only = null }: any = {}) {
    let transitions: any = {
      arm: await (Rover as any).stateMachines.get("arm").events.get("unfold").transitionFor(rover),
      drive: await (Rover as any).stateMachines
        .get("drive")
        .events.get("roll")
        .transitionFor(rover),
    };
    if (only) {
      transitions = { [only]: transitions[only] };
    }
    return new TransitionCollection(Object.values(transitions));
  }
  async function probeCollection(probe: any, { only = null }: any = {}) {
    let events: any = { alpha: "advance_alpha", beta: "advance_beta" };
    if (only) {
      events = { [only]: events[only] };
    }
    const transitions: any = await Promise.all(
      Object.entries(events).map(([attribute, event]) =>
        (Probe as any).stateMachines.get(attribute).events.get(event).transitionFor(probe),
      ),
    );
    return new TransitionCollection(transitions);
  }

  beforeEach(() => {
    bay = new CargoBay();
    bay.drops = 0;
  });

  it("a machine that does not claim is granted an empty set", async () => {
    const bay: any = new OpenBay();
    const transition: any = await (OpenBay as any).stateMachines
      .get("bay")
      .events.get("release")
      .transitionFor(bay);
    expect(TransitionClaim.claim([transition])).toHaveLength(0);
    expect(rbObjIvarDefined(bay, TransitionClaim.CLAIMS_VARIABLE)).toBeFalsy();
  });

  it("a copy gets its own claims", async () => {
    await bay.release();
    for (const copy of [rbObjDup(bay), rbObjClone(bay)]) {
      expect(rbObjIvarDefined(copy, TransitionClaim.CLAIMS_VARIABLE)).toBeFalsy();
    }
  });

  it("one way transition is performed once across threads", async () => {
    const collections = await Promise.all(callers.map(() => releaseCollection()));
    const results = await Promise.all(
      collections.map((collection: any) => new Thread(() => collection.perform()).value()),
    );
    expect(count(results, true)).toEqual(1);
    expect(count(results, false)).toEqual(CALLERS - 1);
    expect(bay.bay).toEqual("empty");
    expect(bay.drops).toEqual(1);
  });

  it("concurrent refusals are contended", async () => {
    const collections = await Promise.all(callers.map(() => releaseCollection()));
    await Promise.all(
      collections.map((collection: any) => new Thread(() => collection.perform()).value()),
    );
    const refusals = collections.map((collection: any) => collection.at(0).refusal);
    expect([...new Set(refusals)].filter((refusal) => refusal !== "contended")).toEqual([null]);
    expect(count(refusals, "contended")).toEqual(CALLERS - 1);
  });

  it("a pair of machines is performed once whichever order a collection lists them", async () => {
    const satellite: any = new Satellite();
    satellite.launches = 0;
    satellite.deploys = 0;
    const collections = await Promise.all(
      callers.map((caller) => satelliteCollection(satellite, { reversed: caller % 2 === 1 })),
    );
    const results = await Promise.all(
      collections.map((collection: any) => new Thread(() => collection.perform()).value()),
    );
    expect(count(results, true)).toEqual(1);
    expect(count(results, false)).toEqual(CALLERS - 1);
    expect(satellite.launches).toEqual(1);
    expect(satellite.deploys).toEqual(1);
  });

  it("a collection refused one claim performs none of its transitions", async () => {
    const deferred = () => {
      let resolve!: (value: unknown) => void;
      const promise = new Promise((it) => (resolve = it));
      return { promise, resolve };
    };
    const rover: any = new Rover();
    rover.armCallbacks = 0;
    rover.driving = deferred();
    rover.resumeDrive = deferred();
    const rolling: any = new Thread(async () =>
      (await roverCollection(rover, { only: "drive" })).perform(),
    );
    expect(await rover.driving.promise).toEqual("claimed");

    expect(
      await new Thread(async () => (await roverCollection(rover)).perform()).value(),
    ).toBeFalsy();
    expect(rover.arm).toEqual("folded");
    expect(rover.armCallbacks).toEqual(0);

    rover.resumeDrive.resolve("go");
    expect(await rolling.join(1), "the held transition never finished").toBeTruthy();
    expect(await rolling.value()).toBeTruthy();
    expect(await (await roverCollection(rover, { only: "arm" })).perform()).toBeTruthy();
    expect(rover.arm).toEqual("open");
  });

  it("fire events performs a one way transition once", async () => {
    const results = await Promise.all(
      callers.map(() => new Thread(() => bay.fireEvents("release")).value()),
    );
    expect(count(results, true)).toEqual(1);
    expect(count(results, false)).toEqual(CALLERS - 1);
    expect(bay.bay).toEqual("empty");
    expect(bay.drops).toEqual(1);
  });

  it("a callback can read the state and fire another event", async () => {
    const lander: any = new Lander();
    lander.trail = [];
    const machine: any = (Lander as any).stateMachines.get("legs");
    expect(
      await new TransitionCollection([
        await machine.events.get("extend_legs").transitionFor(lander),
      ]).perform(),
    ).toBeTruthy();
    expect(lander.trail[0]).toEqual("stowed");
    expect(lander.trail.at(-1)).toBeInstanceOf(Transition);
  });

  it("an acquisition that raises strands none of the claims it took", async () => {
    const probe: any = new Probe();
    const collection: any = await probeCollection(probe);
    probe.fault = "raise";
    const owner: any = await new Thread(async () => {
      await expect(
        (async () => {
          await collection.perform();
        })(),
      ).rejects.toThrow(SensorFault);
      return Fiber.get(TransitionClaim.OWNER_KEY);
    }).value();
    expect(owner).toBeNull();
    expect(rbObjIvarGet(probe, TransitionClaim.CLAIMS_VARIABLE)).toBeEmpty();
    probe.fault = null;
    expect(await (await probeCollection(probe, { only: "alpha" })).perform()).toBeTruthy();
    expect(probe.alpha).toEqual("done");
  });

  it("an acquisition that throws strands none of the claims it took", async () => {
    const probe: any = new Probe();
    const collection: any = await probeCollection(probe);
    probe.fault = "throw";
    const owner: any = await new Thread(async () => {
      await kernelCatch(FAULT_TAG, () => collection.perform());
      return Fiber.get(TransitionClaim.OWNER_KEY);
    }).value();
    expect(owner).toBeNull();
    expect(rbObjIvarGet(probe, TransitionClaim.CLAIMS_VARIABLE)).toBeEmpty();
    probe.fault = null;
    expect(await (await probeCollection(probe, { only: "alpha" })).perform()).toBeTruthy();
    expect(probe.alpha).toEqual("done");
  });

  it("reading the source state holds no lock and can transition another object", async () => {
    const airlock: any = new Airlock();
    airlock.relay = new Relay();
    const machine: any = (Airlock as any).stateMachines.get("door");
    const collection: any = new TransitionCollection([
      await machine.events.get("cycle").transitionFor(airlock),
    ]);
    airlock.armed = true;
    expect(await collection.perform()).toBeTruthy();
    await airlock.engaged;
    expect(airlock.relay.coil).toEqual("live");
    expect(airlock.door).toEqual("cycling");
  });
});
