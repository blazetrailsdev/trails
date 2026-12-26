import { beforeEach, describe, expect, it } from "vitest";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { DirectStateAssignment, PendingStateEvent } from "@blazetrails/state-machines-activerecord";
import { assertRaises } from "./support/assertions.js";
import {
  addColumn,
  attrAccessor,
  createTable,
  denyDirectAssignment,
  newModel,
  newSubclass,
  useModels,
} from "./test-helper.js";

useModels();

async function vehicleModel(block?: (klass: any) => unknown): Promise<any> {
  return newModel(async (klass: any) => {
    await addColumn(klass, "name", "string");
    attrAccessor(klass, "transitionsRun");

    klass.stateMachine({ initial: "parked" }, (m: any) => {
      m.afterTransition((record: any) => {
        record.transitionsRun = (record.transitionsRun || 0) + 1;
      });

      m.event("ignite", (event: any) => event.transition({ parked: "idling" }));
      m.event("park", (event: any) => event.transition({ idling: "parked" }));
    });

    await block?.(klass);
  });
}

function bypassSetter(record: any, name: string, value: unknown): void {
  record._attributes.writeFromUser(name, value);
}

describe("MachineWithDirectStateAssignmentTest", () => {
  let model: any;
  let record: any;

  denyDirectAssignment();
  beforeEach(async () => {
    model = await vehicleModel();
    record = await model.createBang();
  });

  it("should raise on setter with different state", async () => {
    const error: any = await assertRaises(DirectStateAssignment, () => (record.state = "idling"));
    expect(record.state).toEqual("parked");
    expect(record.isChanged).toBeFalsy();
    expect(error.object).toBe(record);
    expect(error.machine.name).toEqual("state");
    expect(error.attribute).toEqual("state");
    expect(error.from).toEqual("parked");
    expect(error.to).toEqual("idling");
  });

  it("should name machine values and alternatives in message", async () => {
    const error: any = await assertRaises(DirectStateAssignment, () => (record.state = "idling"));
    expect(error.message).toContain(`${model.name}#state`);
    expect(error.message).toContain("state machine :state");
    expect(error.message).toContain('"parked"');
    expect(error.message).toContain('"idling"');
    expect(error.message).toContain("stateEvent");
    expect(error.message).toContain("update_column");
    expect(error.message).toContain("reload");
  });

  it("should allow assigning same state", () => {
    record.state = "parked";
    record.state = "parked";
    expect(record.state).toEqual("parked");
    expect(record.isChanged).toBeFalsy();
    expect(record.transitionsRun).toBeNull();
  });

  it("should raise on assign attributes", async () => {
    await assertRaises(DirectStateAssignment, () => record.assignAttributes({ state: "idling" }));
    expect(record.state).toEqual("parked");
  });

  it("should raise on update without saving", async () => {
    await assertRaises(
      DirectStateAssignment,
      async () => await record.update({ name: "Herbie", state: "idling" }),
    );
    expect((await record.reload()).state).toEqual("parked");
    expect(record.name).toBeNull();
  });

  it("should raise on bracket writer", async () => {
    await assertRaises(DirectStateAssignment, () => (record["state"] = "idling"));
    await assertRaises(DirectStateAssignment, () => (record["state"] = "idling"));
    expect(record.state).toEqual("parked");
  });

  it("should raise on write attribute", async () => {
    await assertRaises(DirectStateAssignment, () => record.writeAttribute("state", "idling"));
    expect(record.state).toEqual("parked");
  });

  it("should raise on update attribute", async () => {
    await assertRaises(
      DirectStateAssignment,
      async () => await record.updateAttribute("state", "idling"),
    );
    expect((await record.reload()).state).toEqual("parked");
  });

  it("should allow other attributes", async () => {
    expect(await record.update({ name: "Herbie", state: "parked" })).toBeTruthy();
    expect((await record.reload()).name).toEqual("Herbie");
  });

  it("should transition through events", async () => {
    expect(await record.ignite()).toBeTruthy();
    expect((await record.reload()).state).toEqual("idling");
    expect(await record.parkBang()).toBeTruthy();
    expect((await record.reload()).state).toEqual("parked");
  });

  it("should transition through state event", async () => {
    record.stateEvent = "ignite";
    expect(await record.save()).toBeTruthy();
    expect((await record.reload()).state).toEqual("idling");
    expect(await record.update({ stateEvent: "park" })).toBeTruthy();
    expect((await record.reload()).state).toEqual("parked");
  });

  it("should reject state submitted with state event", async () => {
    await assertRaises(
      DirectStateAssignment,
      async () => await record.update({ stateEvent: "ignite", state: "idling" }),
    );
    await assertRaises(
      DirectStateAssignment,
      async () => await record.update({ state: "idling", stateEvent: "ignite" }),
    );
    expect((await record.reload()).state).toEqual("parked");
  });

  it("should not record a refusal", async () => {
    await assertRaises(DirectStateAssignment, () => (record.state = "idling"));
    expect(record.igniteRefusal).toBeNull();
    expect(record.parkRefusal).toBeNull();
  });

  it("should allow reload after raw update", async () => {
    await model.where({ id: record.id }).updateAll({ state: "idling" });
    expect((await record.reload()).state).toEqual("idling");
    expect(await record.park()).toBeTruthy();
  });
});

describe("MachineWithDirectStateAssignmentInCallbacksTest", () => {
  denyDirectAssignment();
  it("should raise when after transition overwrites destination", async () => {
    const model: any = await vehicleModel((klass: any) =>
      klass.stateMachine((m: any) => {
        m.afterTransition({ on: "ignite" }, (record: any) => {
          record.state = "parked";
        });
      }),
    );
    const record: any = await model.createBang();
    await assertRaises(DirectStateAssignment, async () => await record.ignite());
    expect((await record.reload()).state).toEqual("parked");
  });

  it("should raise when before transition writes destination", async () => {
    const model: any = await vehicleModel((klass: any) =>
      klass.stateMachine((m: any) => {
        m.beforeTransition({ on: "ignite" }, (record: any) => {
          record.state = "idling";
        });
      }),
    );
    const record: any = await model.createBang();
    await assertRaises(DirectStateAssignment, async () => await record.ignite());
    expect((await record.reload()).state).toEqual("parked");
  });

  it("should raise when save callback writes state", async () => {
    const model: any = await vehicleModel((klass: any) =>
      klass.beforeSave((record: any) => {
        if (record.name === "sneaky") record.state = "idling";
      }),
    );
    const record: any = await model.createBang();
    await assertRaises(DirectStateAssignment, async () => await record.update({ name: "sneaky" }));
    expect((await record.reload()).state).toEqual("parked");
  });

  it("should raise when after initialize writes state", async () => {
    const model: any = await vehicleModel((klass: any) =>
      klass.afterInitialize((record: any) => {
        record.state = "idling";
      }),
    );
    await assertRaises(DirectStateAssignment, () => new model());
  });

  it("should roll back state on failed save", async () => {
    const model: any = await vehicleModel((klass: any) =>
      klass.beforeSave((record: any) => {
        if (record.name === "abort") kernelThrow(":abort");
      }),
    );
    const record: any = await model.createBang();
    record.name = "abort";
    expect(await record.ignite()).toBeFalsy();
    expect(record.state).toEqual("parked");
  });

  it("should initialize dynamic initial state", async () => {
    const model: any = await newModel((klass: any) => {
      attrAccessor(klass, "ready");
      klass.stateMachine(
        {
          initial: (record: any) => {
            if (record.ready) {
              return "idling";
            } else {
              return "parked";
            }
          },
        },
        (m: any) => {
          m.event("ignite", (event: any) => {
            event.transition({ parked: "idling" });
          });
        },
      );
    });
    expect(new model().state).toEqual("parked");
    expect(new model({ ready: true }).state).toEqual("idling");
    expect(new model({ ready: true, state: "idling" }).state).toEqual("idling");
    await assertRaises(DirectStateAssignment, () => new model({ state: "idling" }));
  });
});

describe("MachineWithDirectStateAssignmentOnNewRecordTest", () => {
  let model: any;

  denyDirectAssignment();
  beforeEach(async () => {
    model = await vehicleModel();
  });

  it("should allow building with initial state", async () => {
    expect(new model({ state: "parked" }).state).toEqual("parked");
    expect(new model({ state: "parked" }).state).toEqual("parked");
    expect((await (await model.createBang({ state: "parked" })).reload()).state).toEqual("parked");
  });

  it("should raise when building with other state", async () => {
    await assertRaises(DirectStateAssignment, () => new model({ state: "idling" }));
  });

  it("should raise when creating with other state", async () => {
    await assertRaises(
      DirectStateAssignment,
      async () => await model.createBang({ state: "idling" }),
    );
    await assertRaises(DirectStateAssignment, async () => await model.create({ state: "idling" }));
    expect(await model.count()).toEqual(0);
  });

  it("should raise when scope pins other state", async () => {
    expect(model.where({ state: "parked" }).new().state).toEqual("parked");
    await assertRaises(DirectStateAssignment, () => model.where({ state: "idling" }).new());
    await assertRaises(
      DirectStateAssignment,
      async () => await model.findOrCreateBy({ state: "idling" }),
    );
  });

  it("should raise when initializer block writes other state", async () => {
    await assertRaises(
      DirectStateAssignment,
      () =>
        new model({}, (record: any) => {
          record.state = "idling";
        }),
    );
  });

  it("should raise on unsaved record", async () => {
    const record: any = new model();
    await assertRaises(DirectStateAssignment, () => (record.state = "idling"));
    expect(record.state).toEqual("parked");
  });

  it("should raise without initial state", async () => {
    const model: any = await newModel((klass: any) => {
      klass.stateMachine((m: any) => {
        m.event("ignite", (event: any) => {
          event.transition(new Map<any, any>([[null, "idling"]]));
        });
      });
    });
    expect(new model().state).toBeNull();
    await assertRaises(DirectStateAssignment, () => new model({ state: "idling" }));
    const record: any = new model();
    await record.ignite();
    expect(record.state).toEqual("idling");
  });

  it("should allow schema default initial state", async () => {
    const model: any = await newModel(false, async (klass: any) => {
      await createTable(klass.tableName, (t: any) => t.string("state", { default: "parked" }));
      await klass.loadSchema();
      klass.stateMachine((m: any) => {
        m.state("parked", "idling");
      });
    });
    expect(new model({ state: "parked" }).state).toEqual("parked");
    await assertRaises(DirectStateAssignment, () => new model({ state: "idling" }));
  });
});

describe("MachineWithDirectStateAssignmentBackstopTest", () => {
  let model: any;
  let record: any;

  denyDirectAssignment();
  beforeEach(async () => {
    model = await vehicleModel();
    record = await model.createBang();
  });

  it("should refuse to save bypassed state", async () => {
    bypassSetter(record, "state", "idling");
    const error: any = await assertRaises(DirectStateAssignment, async () => await record.save());
    expect(error.from).toEqual("parked");
    expect(error.to).toEqual("idling");
    expect((await model.find(record.id)).state).toEqual("parked");
  });

  it("should refuse to save bypassed state without validation", async () => {
    bypassSetter(record, "state", "idling");
    await assertRaises(DirectStateAssignment, async () => await record.save({ validate: false }));
    await assertRaises(DirectStateAssignment, async () => await record.saveBang());
    await assertRaises(
      DirectStateAssignment,
      async () => await record.updateAttribute("name", "Herbie"),
    );
    expect((await model.find(record.id)).state).toEqual("parked");
  });

  // PERMANENT-SKIP: Ruby Strings are JS string primitives
  it.skip("should refuse to save in place mutation", async () => {
    record.state.replace("idling");
    await assertRaises(DirectStateAssignment, async () => await record.save());
    expect((await model.find(record.id)).state).toEqual("parked");
  });

  it("should refuse to save state bypassed in before save", async () => {
    const model: any = await vehicleModel((klass: any) =>
      klass.beforeSave((record: any) => {
        if (record.name === "sneaky") bypassSetter(record, "state", "idling");
      }),
    );
    const record: any = await model.createBang();
    await assertRaises(DirectStateAssignment, async () => await record.update({ name: "sneaky" }));
    expect((await model.find(record.id)).state).toEqual("parked");
  });

  it("should refuse to transition from bypassed state", async () => {
    bypassSetter(record, "state", "idling");
    record.stateEvent = "park";
    await assertRaises(DirectStateAssignment, async () => await record.save());
    expect((await model.find(record.id)).state).toEqual("parked");
  });

  it("should refuse to validate a transition from bypassed state", async () => {
    bypassSetter(record, "state", "idling");
    record.stateEvent = "park";
    await assertRaises(DirectStateAssignment, async () => await record.isValid());
  });

  it("should save unsaved event transition", async () => {
    expect(await record.ignite(false)).toBeTruthy();
    expect(await record.save()).toBeTruthy();
    expect((await record.reload()).state).toEqual("idling");
  });

  it("should save dup with its state", async () => {
    await record.ignite();
    const copy: any = rbObjDup(record);
    expect(await copy.save()).toBeTruthy();
    expect((await copy.reload()).state).toEqual("idling");
  });

  it("should not legitimize bypassed state on dup", async () => {
    bypassSetter(record, "state", "idling");
    await assertRaises(DirectStateAssignment, async () => await rbObjDup(record).save());
    expect(await model.count()).toEqual(1);
  });

  it("should save after restoring attributes", async () => {
    expect(await record.ignite(false)).toBeTruthy();
    record.restoreAttributes();
    expect(record.state).toEqual("parked");
    expect(await record.save()).toBeTruthy();
  });
});

describe("MachineWithDirectStateAssignmentRawPersistenceTest", () => {
  let model: any;
  let record: any;

  denyDirectAssignment();
  beforeEach(async () => {
    model = await vehicleModel();
    record = await model.createBang();
  });

  it("should update column without callbacks", async () => {
    expect(await record.updateColumn("state", "idling")).toBeTruthy();
    expect(record.state).toEqual("idling");
    expect((await model.find(record.id)).state).toEqual("idling");
    expect(record.transitionsRun).toBeNull();
    expect(await record.park()).toBeTruthy();
  });

  it("should update columns", async () => {
    expect(await record.updateColumns({ state: "idling", name: "Herbie" })).toBeTruthy();
    expect((await model.find(record.id)).state).toEqual("idling");
    expect(await record.save()).toBeTruthy();
  });

  it("should leave other instances stale until reload", async () => {
    const other: any = await model.find(record.id);
    await model.where({ id: record.id }).updateAll({ state: "idling" });
    expect(other.state).toEqual("parked");
    expect((await other.reload()).state).toEqual("idling");
  });

  it("should insert and upsert", async () => {
    await model.insertAll([{ state: "idling" }]);
    await model.upsert({ id: record.id, state: "idling" });
    expect((await model.order("id").pluck("state")).sort()).toEqual(["idling", "idling"]);
    expect((await record.reload()).state).toEqual("idling");
  });
});

describe("MachineWithDirectStateAssignmentBecomesTest", () => {
  let model: any;
  let other: any;
  let record: any;

  denyDirectAssignment();
  beforeEach(async () => {
    model = await vehicleModel();
    const table: any = model.tableName;
    other = await newModel(false, (klass: any) => {
      klass.tableName = table;
      attrAccessor(klass, "transitionsRun");
      klass.stateMachine({ initial: "parked" }, (m: any) => {
        m.afterTransition((otherRecord: any) => {
          otherRecord.transitionsRun = (otherRecord.transitionsRun || 0) + 1;
        });
        m.event("ignite", (event: any) => {
          event.transition({ parked: "idling" });
        });
      });
    });
    record = await model.createBang();
    await record.ignite();
  });

  it("should preserve state without callbacks", async () => {
    const became: any = record.becomes(other);
    expect(became.state).toEqual("idling");
    expect(became.transitionsRun).toBeNull();
    expect(await became.save()).toBeTruthy();
  });

  it("should not legitimize bypassed state", async () => {
    bypassSetter(record, "state", "parked");
    const became: any = record.becomes(other);
    await assertRaises(DirectStateAssignment, async () => await became.save());
    expect((await model.find(record.id)).state).toEqual("idling");
  });

  it("should refuse with pending state event", async () => {
    record.stateEvent = "park";
    const error: any = await assertRaises(PendingStateEvent, () => record.becomes(other));
    expect(error.message).toContain("stateEvent");
  });

  it("should refuse with prepared transition", async () => {
    record.stateEvent = "park";
    expect(await record.isValid()).toBeTruthy();
    await assertRaises(PendingStateEvent, () => record.becomes(other));
  });
});

describe("MachineWithDirectStateAssignmentOnIntegerColumnTest", () => {
  let model: any;
  let record: any;

  denyDirectAssignment();
  beforeEach(async () => {
    model = await newModel(false, async (klass: any) => {
      await createTable(klass.tableName, (t: any) => t.integer("state"));
      await klass.loadSchema();
      klass.stateMachine({ initial: "parked" }, (m: any) => {
        m.event("ignite", (event: any) => {
          event.transition({ parked: "idling" });
        });
      });
    });
    record = await model.createBang();
  });

  it("should allow equivalent values", () => {
    record.state = "parked";
    record.state = "parked";
    record.state = 0;
    expect(record.isChanged).toBeFalsy();
  });

  it("should raise on different values", async () => {
    await assertRaises(DirectStateAssignment, () => (record.state = 1));
    await assertRaises(DirectStateAssignment, () => (record.state = "idling"));
    expect(record.state).toEqual("parked");
  });

  it("should allow building with initial integer", async () => {
    expect(new model({ state: 0 }).state).toEqual("parked");
    await assertRaises(DirectStateAssignment, () => new model({ state: 1 }));
  });
});

describe("MachineWithDirectStateAssignmentOnAliasTest", () => {
  denyDirectAssignment();
  it("should guard alias of machine attribute", async () => {
    const model: any = await newModel((klass: any) => {
      klass.aliasAttribute("vehicle_status", "state");
      klass.stateMachine({ initial: "parked" }, (m: any) => {
        m.event("ignite", (event: any) => {
          event.transition({ parked: "idling" });
        });
      });
    });
    const record: any = await model.createBang();
    await assertRaises(DirectStateAssignment, () => (record.vehicle_status = "idling"));
    await assertRaises(DirectStateAssignment, () =>
      record.assignAttributes({ vehicle_status: "idling" }),
    );
    await assertRaises(DirectStateAssignment, () => new model({ vehicle_status: "idling" }));
    expect(new model({ vehicle_status: "parked" }).state).toEqual("parked");
  });

  it("should guard alias declared after machine", async () => {
    const model: any = await newModel((klass: any) => {
      klass.stateMachine({ initial: "parked" }, (m: any) => {
        m.event("ignite", (event: any) => {
          event.transition({ parked: "idling" });
        });
      });
      klass.aliasAttribute("vehicle_status", "state");
    });
    const record: any = await model.createBang();
    await assertRaises(DirectStateAssignment, () => (record.vehicle_status = "idling"));
    await assertRaises(DirectStateAssignment, () => new model({ vehicle_status: "idling" }));
    expect(new model({ vehicle_status: "parked" }).state).toEqual("parked");
  });

  it("should guard column behind aliased machine attribute", async () => {
    const model: any = await newModel((klass: any) => {
      klass.aliasAttribute("vehicle_status", "state");
      klass.stateMachine("status", { attribute: "vehicle_status", initial: "parked" }, (m: any) => {
        m.event("ignite", (event: any) => {
          event.transition({ parked: "idling" });
        });
      });
    });
    const record: any = await model.createBang();
    await assertRaises(DirectStateAssignment, () => (record.state = "idling"));
    await assertRaises(DirectStateAssignment, () => (record.vehicle_status = "idling"));
    expect(await record.ignite()).toBeTruthy();
    expect((await record.reload()).vehicle_status).toEqual("idling");
  });

  it("should guard alias declared on a subclass", async () => {
    const model: any = await newModel((klass: any) => {
      klass.stateMachine({ initial: "parked" }, (m: any) => {
        m.event("ignite", (event: any) => {
          event.transition({ parked: "idling" });
        });
      });
    });
    const subclass: any = newSubclass(model);
    subclass.aliasAttribute("vehicle_status", "state");
    const record: any = await subclass.createBang();
    await assertRaises(DirectStateAssignment, () => (record.vehicle_status = "idling"));
    await assertRaises(DirectStateAssignment, () => (record.state = "idling"));
    expect(record.state).toEqual("parked");
  });

  it("should guard alias on a subclass defined before the machine", async () => {
    const model: any = await newModel();
    const subclass: any = newSubclass(model);
    subclass.aliasAttribute("vehicle_status", "state");
    model.stateMachine({ initial: "parked" }, (m: any) => {
      m.event("ignite", (event: any) => {
        event.transition({ parked: "idling" });
      });
    });
    const record: any = await subclass.createBang();
    await assertRaises(DirectStateAssignment, () => (record.vehicle_status = "idling"));
    expect(record.state).toEqual("parked");
  });
});

describe("MachineWithDirectStateAssignmentOnMultipleMachinesTest", () => {
  let model: any;
  let record: any;

  denyDirectAssignment();
  beforeEach(async () => {
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "alarm_state", "string");
      klass.stateMachine({ initial: "parked" }, (m: any) => {
        m.event("ignite", (event: any) => {
          event.transition({ parked: "idling" });
        });
      });
      klass.stateMachine("alarm_state", { initial: "active", namespace: "alarm" }, (m: any) => {
        m.event("disable", (event: any) => {
          event.transition({ active: "off" });
        });
      });
    });
    record = await model.createBang();
  });

  it("should guard every machine", async () => {
    await assertRaises(DirectStateAssignment, () => (record.state = "idling"));
    const error: any = await assertRaises(
      DirectStateAssignment,
      () => (record.alarm_state = "off"),
    );
    expect(error.machine.name).toEqual("alarm_state");
  });

  it("should fire namespaced events", async () => {
    expect(await record.disableAlarm()).toBeTruthy();
    expect((await record.reload()).alarm_state).toEqual("off");
    expect(record.state).toEqual("parked");
  });

  it("should build with initial states", async () => {
    const record: any = new model({ state: "parked", alarm_state: "active" });
    expect([record.state, record.alarm_state]).toEqual(["parked", "active"]);
    await assertRaises(DirectStateAssignment, () => new model({ alarm_state: "off" }));
  });
});

describe("MachineWithDirectStateAssignmentOnSiblingMachinesTest", () => {
  let model: any;

  denyDirectAssignment();
  beforeEach(async () => {
    model = await newModel((klass: any) => {
      klass.stateMachine({ initial: "parked" }, (m: any) => {
        m.event("ignite", (event: any) => {
          event.transition({ parked: "idling" });
        });
      });
      klass.stateMachine("public_state", { attribute: "state" }, (m: any) => {
        m.event("park", (event: any) => {
          event.transition({ idling: "parked" });
        });
      });
    });
  });

  it("should build with initial state of either machine", async () => {
    expect(new model({ state: "parked" }).state).toEqual("parked");
    await assertRaises(DirectStateAssignment, () => new model({ state: "idling" }));
  });

  it("should transition through both machines", async () => {
    const record: any = await model.createBang();
    expect(await record.ignite()).toBeTruthy();
    await assertRaises(DirectStateAssignment, () => (record.state = "parked"));
    expect(await record.update({ publicStateEvent: "park" })).toBeTruthy();
    expect((await record.reload()).state).toEqual("parked");
  });
});

function directStateAssignmentOnTransientAttributeTests(
  transientKind: "accessor" | "attribute",
): () => any {
  let model: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel((klass: any) => {
      if (transientKind === "accessor") attrAccessor(klass, "status");
      else klass.attribute("status", "string");
      klass.stateMachine("status", { initial: "one" }, (m: any) => {
        m.event("advance", (event: any) => event.transition({ one: "two" }));
      });
    });
    record = await model.createBang();
  });

  it("should raise on setter", async () => {
    await assertRaises(DirectStateAssignment, () => (record.status = "two"));
    expect(record.status).toEqual("one");
  });

  it("should allow same state", () => {
    record.status = "one";
    record.status = "one";

    expect(record.status).toEqual("one");
  });

  it("should raise when building with other state", async () => {
    expect(new model({ status: "one" }).status).toEqual("one");
    await assertRaises(DirectStateAssignment, () => new model({ status: "two" }));
  });

  it("should transition through events", async () => {
    expect(await record.advance()).toBeTruthy();
    expect(record.status).toEqual("two");
  });

  return () => record;
}

describe("MachineWithDirectStateAssignmentOnAttrAccessorTest", () => {
  denyDirectAssignment();
  directStateAssignmentOnTransientAttributeTests("accessor");
});

describe("MachineWithDirectStateAssignmentOnAttributesApiTest", () => {
  denyDirectAssignment();
  const record = directStateAssignmentOnTransientAttributeTests("attribute");

  it("should raise on write attribute", async () => {
    await assertRaises(DirectStateAssignment, () => record().writeAttribute("status", "two"));
    await assertRaises(DirectStateAssignment, () => record().writeAttribute("status", "two"));
  });
});
