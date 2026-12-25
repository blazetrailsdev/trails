import { beforeEach, describe, expect, it } from "vitest";
import "./test-helper.js";
import { extend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { MacroMethods } from "@blazetrails/state-machines";
import { newClass } from "./support/new-class.js";
import { assertRaises } from "./support/assertions.js";

const later = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

const claiming = {
  claimsTransitions(): boolean {
    return true;
  },
};

describe("two events at once on one record", () => {
  let log: string[];
  let Vehicle: any;

  beforeEach(() => {
    log = [];
    Vehicle = class {
      [key: string]: any;
      fail = false;
      nested = false;
      static {
        (extend(this, MacroMethods) as any).stateMachine(
          { initial: "parked", action: "save" },
          (machine: any) => {
            extend(machine, claiming);
            machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
            machine.event("park", (event: any) =>
              event.transition({ from: machine.any, to: "parked" }),
            );
            machine.beforeTransition({ on: "ignite" }, async (vehicle: any) => {
              await later();
              if (vehicle.nested) log.push(String(Boolean(await vehicle.park())));
            });
          },
        );
      }
      constructor() {
        this.initializeStateMachines();
      }
      async save() {
        await later();
        if (this.fail) throw new ArgumentError("save failed");
        return true;
      }
    };
  });

  it("performs one and refuses the other as contended", async () => {
    const vehicle = new Vehicle();
    const [ignited, parked] = await Promise.all([vehicle.ignite(), vehicle.park()]);
    expect(ignited).toBeTruthy();
    expect(parked).toBe(false);
    expect(vehicle.parkRefusal).toBe("contended");
    expect(vehicle.state).toBe("idling");
  });

  it("allows an event awaited inside a callback of the first", async () => {
    const vehicle = new Vehicle();
    vehicle.nested = true;
    await vehicle.ignite();
    expect(log).toEqual(["true"]);
    expect(vehicle.parkRefusal).toBeNull();
  });

  it("does not refuse a later event after a success or an error", async () => {
    const vehicle = new Vehicle();
    expect(await vehicle.ignite()).toBeTruthy();
    expect(await vehicle.park()).toBeTruthy();

    vehicle.fail = true;
    await assertRaises(ArgumentError, () => vehicle.ignite());
    expect(vehicle.state).toBe("parked");

    vehicle.fail = false;
    expect(await vehicle.ignite()).toBeTruthy();
    expect(vehicle.state).toBe("idling");
  });

  it("transitions two records independently", async () => {
    const vehicles = [new Vehicle(), new Vehicle()];
    const results = await Promise.all(vehicles.map((vehicle) => vehicle.ignite()));
    expect(results.every(Boolean)).toBe(true);
    expect(vehicles.map((vehicle) => vehicle.state)).toEqual(["idling", "idling"]);
  });
});

describe("a guard that answers a promise", () => {
  const build = (conditions: object): any => {
    const klass: any = newClass();
    klass.stateMachine({ initial: "parked" }, (machine: any) => {
      machine.event("ignite", (event: any) => event.transition({ parked: "idling" }, conditions));
    });
    return new klass();
  };

  it("refuses when if answers false", async () => {
    const vehicle = build({ if: async () => false });
    expect(await vehicle.canIgnite()).toBe(false);
    expect(await vehicle.ignite()).toBe(false);
    expect(vehicle.igniteRefusal).toBe("guard");
  });

  it("allows when unless answers false and refuses when it answers true", async () => {
    expect(await build({ unless: async () => false }).ignite()).toBeTruthy();
    expect(await build({ unless: async () => true }).ignite()).toBe(false);
  });
});

describe("what a constructor cannot await", () => {
  it("raises for a dynamic initial state that answers a promise", () => {
    const klass: any = newClass();
    klass.stateMachine("status", { initial: async () => "parked" }, (machine: any) =>
      machine.state("parked"),
    );
    expect(() => new klass()).toThrow(/:status/);
  });
});

describe("a method the class defines itself", () => {
  it("reaches the generated one through super", async () => {
    const klass: any = class Vehicle {
      [key: string]: any;
      static {
        (extend(this, MacroMethods) as any).stateMachine({ initial: "parked" }, (machine: any) => {
          machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
        });
      }
      constructor() {
        this.initializeStateMachines();
      }
      async ignite(...args: unknown[]) {
        this.keyTurned = true;
        return rbCallSuper(this, Vehicle.prototype.ignite, ...args);
      }
    };
    const vehicle = new klass();
    expect(await vehicle.ignite()).toBeTruthy();
    expect(vehicle.keyTurned).toBe(true);
    expect(vehicle.state).toBe("idling");
  });
});

describe("a machine reopened in a subclass", () => {
  it("leaves the parent's machine unchanged", () => {
    const parent: any = newClass();
    parent.stateMachine({ initial: "parked" });
    const child: any = class extends parent {
      static {
        (this as any).stateMachine((machine: any) => machine.state("idling"));
      }
    };
    expect(child.stateMachine().states.length).toBe(2);
    expect(parent.stateMachine().states.length).toBe(1);
  });
});
