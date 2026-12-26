import { beforeEach, describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { DirectStateAssignment } from "@blazetrails/state-machines-activerecord";
import { assertRaises } from "./support/assertions.js";
import { denyDirectAssignment, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithDirectAssignmentAllowedByDefaultTest", () => {
  let model: any;

  beforeEach(async () => {
    model = await newModel((klass: any) => {
      klass.stateMachine({ initial: "parked" }, (m: any) => {
        m.event("ignite", (event: any) => {
          event.transition({ parked: "idling" });
        });
      });
    });
  });

  it("should allow direct assignment by default", () => {
    expect(model.stateMachine().directAssignment()).toEqual("allow");
    expect(model.stateMachine().isDirectAssignmentDenied()).toBeFalsy();
  });

  it("should persist state written through setter", async () => {
    const record: any = await model.createBang();
    record.state = "idling";
    expect(await record.save()).toBeTruthy();
    expect((await record.reload()).state).toEqual("idling");
  });

  it("should persist state written through update", async () => {
    const record: any = await model.createBang();
    expect(await record.update({ state: "idling" })).toBeTruthy();
    expect((await record.reload()).state).toEqual("idling");
  });

  it("should create with non initial state", async () => {
    expect((await (await model.createBang({ state: "idling" })).reload()).state).toEqual("idling");
  });

  it("should still fire events", async () => {
    const record: any = await model.createBang();
    expect(await record.ignite()).toBeTruthy();
    expect((await record.reload()).state).toEqual("idling");
  });

  it("should allow becomes with queued event", async () => {
    const record: any = await model.createBang();
    record.stateEvent = "ignite";
    expect(record.becomes(model).state).toEqual("parked");
  });
});

describe("MachineWithDirectAssignmentDeniedTest", () => {
  let model: any;

  beforeEach(async () => {
    model = await newModel((klass: any) => {
      klass.stateMachine({ initial: "parked", directAssignment: "deny" }, (m: any) => {
        m.event("ignite", (event: any) => {
          event.transition({ parked: "idling" });
        });
      });
    });
  });

  it("should deny direct assignment", async () => {
    expect(model.stateMachine().directAssignment()).toEqual("deny");
    await assertRaises(DirectStateAssignment, async () => {
      (await model.createBang()).state = "idling";
    });
  });

  it("should deny creating with non initial state", async () => {
    await assertRaises(
      DirectStateAssignment,
      async () => await model.createBang({ state: "idling" }),
    );
  });

  it("should keep denying in subclasses", async () => {
    const subclass: any = class DeniedVehicleSubclass extends model {};
    subclass.stateMachine((m: any) => {
      m.event("park", (event: any) => {
        event.transition({ idling: "parked" });
      });
    });
    expect(subclass.stateMachine().isDirectAssignmentDenied()).toBeTruthy();
    await assertRaises(DirectStateAssignment, async () => {
      (await subclass.createBang()).state = "idling";
    });
  });
});

describe("MachineWithDirectAssignmentGlobalDefaultTest", () => {
  denyDirectAssignment();
  it("should deny when global default is deny", async () => {
    const model: any = await newModel((klass: any) => {
      klass.stateMachine({ initial: "parked" }, (m: any) => {
        m.state("idling");
      });
    });
    await assertRaises(DirectStateAssignment, async () => {
      (await model.createBang()).state = "idling";
    });
  });

  it("should let machine allow over global deny", async () => {
    const model: any = await newModel((klass: any) => {
      klass.stateMachine({ initial: "parked", directAssignment: "allow" }, (m: any) => {
        m.state("idling");
      });
    });
    const record: any = await model.createBang();
    record.state = "idling";
    expect(await record.save()).toBeTruthy();
  });
});

describe("MachineWithDirectAssignmentOnSiblingMachinesTest", () => {
  it("should guard attribute when one sibling denies", async () => {
    const model: any = await newModel((klass: any) => {
      klass.stateMachine({ initial: "parked", directAssignment: "deny" }, (m: any) => {
        m.state("idling");
      });
      klass.stateMachine("public_state", { attribute: "state" }, (m: any) => {
        m.event("ignite", (event: any) => {
          event.transition({ parked: "idling" });
        });
      });
    });
    await assertRaises(DirectStateAssignment, async () => {
      (await model.createBang()).state = "idling";
    });
  });
});

describe("MachineWithInvalidDirectAssignmentTest", () => {
  it("should reject unknown mode", async () => {
    const error: any = await assertRaises(
      ArgumentError,
      async () =>
        await newModel((klass: any) => {
          klass.stateMachine({ initial: "parked", directAssignment: "maybe" });
        }),
    );
    expect(error.message).toMatch(/Invalid direct_assignment: :maybe/);
  });
});
