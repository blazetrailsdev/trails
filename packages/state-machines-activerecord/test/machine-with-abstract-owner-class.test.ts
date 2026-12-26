import { beforeEach, describe, expect, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { extend } from "@blazetrails/ruby-compat/include";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { MacroMethods } from "@blazetrails/state-machines";
import { DirectStateAssignment } from "@blazetrails/state-machines-activerecord";
import { assertRaises } from "./support/assertions.js";
import { createTable, useModels } from "./test-helper.js";

useModels();

describe("MachineWithAbstractOwnerClassTest", () => {
  let abstract: any;
  let model: any;

  beforeEach(async () => {
    const tableName = `abstract_owners_${SecureRandom.hex(6)}`;
    await createTable(tableName);
    abstract = class AbstractOwner extends Base {
      static override abstractClass = true;
    };
    extend(abstract, MacroMethods);
    abstract.stateMachine({ initial: "parked" }, (m: any) => {
      m.event("ignite", (event: any) => {
        event.transition({ parked: "idling" });
      });
    });
    model = class AbstractOwnerSubclass extends abstract {
      static tableName = tableName;
    };
    await model.loadSchema();
  });

  it("should keep the abstract class as the machine owner", () => {
    expect(model.stateMachine().ownerClass).toBe(abstract);
  });

  it("should load a record of a concrete subclass", async () => {
    const id: any = (await model.createBang()).id;
    expect((await model.find(id)).state).toEqual("parked");
  });

  it("should fire events on a loaded record", async () => {
    const record: any = await model.find((await model.createBang()).id);
    expect(await record.ignite()).toBeTruthy();
    expect((await model.find(record.id)).state).toEqual("idling");
  });
});

describe("MachineWithAbstractOwnerClassDenyingDirectAssignmentTest", () => {
  let abstract: any;
  let model: any;

  beforeEach(async () => {
    const tableName = `abstract_deny_owners_${SecureRandom.hex(6)}`;
    await createTable(tableName);
    abstract = class AbstractDenyOwner extends Base {
      static override abstractClass = true;
    };
    extend(abstract, MacroMethods);
    abstract.stateMachine({ initial: "parked", directAssignment: "deny" }, (m: any) => {
      m.event("ignite", (event: any) => {
        event.transition({ parked: "idling" });
      });
    });
    model = class AbstractDenyOwnerSubclass extends abstract {
      static tableName = tableName;
    };
    await model.loadSchema();
  });

  it("should create a record in the initial state", async () => {
    expect((await model.find((await model.createBang()).id)).state).toEqual("parked");
  });

  it("should fire events on a loaded record", async () => {
    const record: any = await model.find((await model.createBang()).id);
    expect(await record.ignite()).toBeTruthy();
    expect((await model.find(record.id)).state).toEqual("idling");
  });

  it("should allow assigning the current state", async () => {
    const record: any = await model.createBang();
    record.state = "parked";
    expect(record.state).toEqual("parked");
  });

  it("should refuse a direct state change", async () => {
    const record: any = await model.createBang();
    await assertRaises(DirectStateAssignment, () => (record.state = "idling"));
    expect(record.state).toEqual("parked");
  });

  it("should refuse a non initial state on build", async () => {
    await assertRaises(DirectStateAssignment, () => new model({ state: "idling" }));
  });

  it("should refuse a direct state change through an alias declared on the subclass", async () => {
    model.aliasAttribute("status", "state");
    const record: any = await model.createBang();
    await assertRaises(DirectStateAssignment, () => (record.status = "idling"));
    expect(record.state).toEqual("parked");
  });

  it("should refuse a direct state change through an alias declared on the abstract owner", async () => {
    abstract.aliasAttribute("status", "state");
    const record: any = await model.createBang();
    await assertRaises(DirectStateAssignment, () => (record.status = "idling"));
    expect(record.state).toEqual("parked");
  });
});
