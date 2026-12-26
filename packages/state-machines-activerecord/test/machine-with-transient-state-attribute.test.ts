import { beforeEach, describe, expect, it } from "vitest";
import { DirectStateAssignment } from "@blazetrails/state-machines-activerecord";
import { assertRaises } from "./support/assertions.js";
import { attrAccessor, newModel, useModels } from "./test-helper.js";

useModels();

function transientStateAttributeTests(transientKind: "accessor" | "attribute"): void {
  let model: any;

  beforeEach(async () => {
    model = await buildModel({ initial: "one" });
  });

  async function buildModel({
    initial,
    directAssignment = "allow",
  }: {
    initial: any;
    directAssignment?: string;
  }): Promise<any> {
    return newModel((klass: any) => {
      if (transientKind === "accessor") attrAccessor(klass, "status");
      else klass.attribute("status", "string");
      attrAccessor(klass, "gubbins", "validated");

      klass.stateMachine("status", { initial, directAssignment }, (m: any) => {
        m.event("one_to_two", (event: any) => event.transition({ one: "two" }));
        m.event("two_to_three", (event: any) => event.transition({ two: "three" }));

        m.state("one", "two", (state: any) => {
          state.validate((record: any) => {
            record.validated = true;
            if (record.gubbins === null) record.errors.add("gubbins", "missing");
          });
        });
        m.state("three");
      });
    });
  }

  it("should initialize state on new record", () => {
    expect(new model().status).toEqual("one");
  });

  it("should initialize state on loaded record", async () => {
    const { id } = await model.createBang({ gubbins: 1 });

    expect((await model.find(id)).status).toEqual("one");
  });

  it("should be able to fire events on loaded record", async () => {
    const { id } = await model.createBang({ gubbins: 1 });
    const record = await model.find(id);
    record.gubbins = 1;

    expect(await record.canOneToTwo()).toBeTruthy();
    expect(await record.oneToTwo()).toBeTruthy();
    expect(record.status).toEqual("two");
  });

  it("should run state validations on new record", async () => {
    const record = new model();

    expect(await record.isValid()).toBeFalsy();
    expect(record.validated).toBeTruthy();
    expect(record.errors.get("gubbins")).toContain("missing");
  });

  it("should run state validations when transitioning", async () => {
    const { id } = await model.createBang({ gubbins: 1 });
    const record = await model.find(id);

    expect(await record.oneToTwo()).toBeFalsy();
    expect(record.validated).toBeTruthy();
    expect(record.errors.get("gubbins")).toContain("missing");
    expect(record.status).toEqual("one");
  });

  it("should not run state validations outside scoped states", async () => {
    const record = new model({ gubbins: 1 });
    await record.oneToTwo(false);
    await record.twoToThree(false);
    record.gubbins = null;

    expect(await record.isValid()).toBeTruthy();
    expect(record.validated).toBeFalsy();
  });

  it("should initialize state before after initialize", async () => {
    let status: string | null = null;
    model.afterInitialize((record: any) => {
      if (record.isPersisted()) ({ status } = record);
    });
    const { id } = await model.createBang({ gubbins: 1 });
    await model.find(id);

    expect(status).toEqual("one");
  });

  it("should refuse direct state write in after initialize", async () => {
    const model = await buildModel({ initial: "one", directAssignment: "deny" });
    model.afterInitialize((record: any) => {
      if (record.isPersisted()) record.status = "three";
    });
    const { id } = await model.createBang({ gubbins: 1 });

    await assertRaises(DirectStateAssignment, () => model.find(id));
  });

  it("should evaluate dynamic initial state against loaded record", async () => {
    const model = await buildModel({
      initial: (record: any) => (record.isPersisted() ? "two" : "one"),
    });
    const { id } = await model.createBang({ gubbins: 1 });

    expect(new model().status).toEqual("one");
    expect((await model.find(id)).status).toEqual("two");
  });
}

describe("MachineWithAttrAccessorStateAttributeTest", () => {
  transientStateAttributeTests("accessor");
});

describe("MachineWithAttributesApiStateAttributeTest", () => {
  transientStateAttributeTests("attribute");
});

describe("MachineWithColumnStateAttributeLoadTest", () => {
  it("should not initialize state of loaded record", async () => {
    const model: any = await newModel((klass: any) => {
      klass.stateMachine({ initial: "parked" });
    });
    const id: any = (await model.createBang()).id;
    await model.where({ id }).updateAll({ state: null });
    expect((await model.find(id)).state).toBeNull();
  });
});
