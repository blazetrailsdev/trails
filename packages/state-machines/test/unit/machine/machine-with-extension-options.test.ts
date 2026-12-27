import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, extend, include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";

describe("MachineWithExtensionOptionsTest", () => {
  const ASYNC_MISSING =
    /The :async state machine option is provided by the state_machines-async gem, which is not loaded; add it to your Gemfile and require 'state_machines-async'/;
  class Beacon {
    static readonly [classModule] = true;
    reopenOptions() {
      // @ts-expect-error invalid on purpose
      return [...rbCallSuper(this, Beacon.prototype.reopenOptions), ...["beacon"]];
    }
    reopen(options: any) {
      rbCallSuper(this, Beacon.prototype.reopen, options);
      if ("beacon" in options) {
        return ((this as any)._beacon = options.beacon);
      }
    }
  }

  class AsyncByDefault {
    static readonly [classModule] = true;
    static _defaults: any = { async: true };
  }
  include(AsyncByDefault, Base);
  class BeaconMachine extends Machine {
    declare definedWith: any;
    declare statesWhenDefined: any;
    creationOptions() {
      return [...super.creationOptions(), ...["beacon"]];
    }
    afterDefinition(options: any) {
      super.afterDefinition(options);
      this.definedWith = options;
      return (this.statesWhenDefined = this.states.map((it: any) => it.name));
    }
  }
  class LitByDefault {
    static readonly [classModule] = true;
    static _defaults: any = { beacon: "lit" };
  }
  include(LitByDefault, Base);
  let klass: any;

  beforeEach(() => {
    klass = newClass();
  });

  afterEach(() => {
    Integrations.reset();
  });

  it("should name the gem when async is given on creation", async () => {
    const error: any = await assertRaises(ArgumentError, () => {
      klass.stateMachine("status", { async: true });
    });
    expect(error.message).toMatch(ASYNC_MISSING);
    expect(rbObjRespondTo(klass, "stateMachines") && klass.stateMachines.has("status")).toBeFalsy();
  });

  it("should name the gem even when async is false", async () => {
    const error: any = await assertRaises(ArgumentError, () => {
      new Machine(klass, { async: false });
    });
    expect(error.message).toMatch(ASYNC_MISSING);
  });

  it("should name the gem when async is given on reopening", async () => {
    klass.stateMachine("status", { initial: "parked" });
    const error: any = await assertRaises(ArgumentError, () => {
      klass.stateMachine("status", { async: true });
    });
    expect(error.message).toMatch(ASYNC_MISSING);
  });

  it("should name the gem when async is given on reopening in a subclass", async () => {
    klass.stateMachine("status", { initial: "parked" });
    const subclass: any = newClass(klass);
    const error: any = await assertRaises(ArgumentError, () => {
      subclass.stateMachine("status", { async: true });
    });
    expect(error.message).toMatch(ASYNC_MISSING);
    expect(subclass.stateMachine("status")).toBe(klass.stateMachine("status"));
  });

  it("should name the gem when an integration default supplies async", async () => {
    Integrations.register(AsyncByDefault);
    const error: any = await assertRaises(ArgumentError, () => {
      new Machine(klass, { integration: "async-by-default" });
    });
    expect(error.message).toMatch(ASYNC_MISSING);
  });

  it("should accept only the core options on creation by default", () => {
    expect(new Machine(klass).creationOptions()).toEqual([
      "attribute",
      "initial",
      "initialize",
      "action",
      "plural",
      "namespace",
      "integration",
      "messages",
      "useTransactions",
    ]);
  });

  it("should hand an extension option to after definition once the block ran", () => {
    const machine: any = new BeaconMachine(
      klass,
      { beacon: "lit", initial: "parked" },
      (machine: any) => machine.state("idling"),
    );
    expect(machine.definedWith.beacon).toEqual("lit");
    expect(machine.statesWhenDefined).toContainEqual("idling");
  });

  it("should hand an integration default for an extension option to after definition", () => {
    Integrations.register(LitByDefault);
    expect(new BeaconMachine(klass, { integration: "lit-by-default" }).definedWith.beacon).toEqual(
      "lit",
    );
  });

  it("should let the caller override an integration default with false", () => {
    Integrations.register(LitByDefault);
    const machine: any = new BeaconMachine(klass, { integration: "lit-by-default", beacon: false });
    expect(Object.keys(machine.definedWith)).toContain("beacon");
    expect(machine.definedWith.beacon).toBeFalsy();
  });

  it("should still report other unknown options as unknown", async () => {
    const error: any = await assertRaises(ArgumentError, () => {
      new Machine(klass, { turbo: true });
    });
    expect(error.message).toMatch(/Unknown key: :turbo/);
  });

  it("should accept only initial on reopening by default", () => {
    const machine: any = new Machine(klass);
    expect(machine.reopenOptions()).toEqual(["initial"]);
  });

  it("should not claim transitions by default", () => {
    expect(new Machine(klass).claimsTransitions()).toBeFalsy();
  });

  it("should apply an option an extension makes reopenable", () => {
    const machine: any = new Machine(klass, { initial: "parked" });
    extend(machine, Beacon);
    Machine.findOrCreate(klass, { beacon: "lit" });
    expect(machine._beacon).toEqual("lit");
  });

  it("should list the reopenable options when refusing one", async () => {
    extend(new Machine(klass), Beacon);
    const error: any = await assertRaises(ArgumentError, () => {
      Machine.findOrCreate(klass, { attribute: "status" });
    });
    expect(error.message).toMatch(/reopening it accepts only :initial, :beacon$/);
  });

  it("should apply a reopenable option to the copy in a subclass", () => {
    const machine: any = new Machine(klass, { initial: "parked" });
    extend(machine, Beacon);
    const subclass: any = newClass(klass);
    const copy: any = Machine.findOrCreate(subclass, { beacon: "lit" });
    expect(copy).not.toBe(machine);
    expect(copy._beacon).toEqual("lit");
    expect(machine._beacon).toBeUndefined();
  });
});
