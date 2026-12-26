import { beforeEach, describe, expect, it } from "vitest";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { Machine } from "@blazetrails/state-machines";
import { attrAccessor, createInState, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithDynamicInitialStateTest", () => {
  let model: any;
  let machine: any;

  beforeEach(async () => {
    model = await newModel((klass: any) => {
      attrAccessor(klass, "value");
    });
    machine = new Machine(model, {
      initial: (_object: any) => {
        return "parked";
      },
    });
    machine.state("parked");
  });

  it("should set initial state on created object", () => {
    const record: any = new model();
    expect(record.state).toEqual("parked");
  });

  it("should still set attributes", () => {
    const record: any = new model({ value: 1 });
    expect(record.value).toEqual(1);
  });

  it("should still allow initialize blocks", () => {
    let blockArgs: any = null;
    const record: any = new model({}, (...args: any[]) => {
      blockArgs = args;
    });
    expect(blockArgs).toEqual([record]);
  });

  it("should set attributes prior to initialize block", () => {
    let state: any = null;
    new model({}, (record: any) => {
      state = record.state;
    });
    expect(state).toEqual("parked");
  });

  it("should set attributes prior to after initialize hook", () => {
    let state: any = null;
    model.afterInitialize((record: any) => {
      state = record.state;
    });
    new model();
    expect(state).toEqual("parked");
  });

  it("should set initial state after setting attributes", () => {
    ((klass: any) => {
      attrAccessor(klass, "stateDuringSetter");
      Object.defineProperty(klass.prototype, "value", {
        set(this: any, _value: any) {
          this.stateDuringSetter = this.state || "nil";
        },
        configurable: true,
      });
    })(model);
    const record: any = new model({ value: 1 });
    expect(record.stateDuringSetter).toEqual("nil");
  });

  it("should not set initial state after already initialized", async () => {
    machine.event("ignite", (event: any) => {
      event.transition({ parked: "idling" });
    });
    const record: any = new model({ value: 1 });
    expect(record.state).toEqual("parked");
    await record.ignite(false);
    record.attributes = {};
    expect(record.state).toEqual("idling");
  });

  it("should persist initial state", async () => {
    const record: any = new model();
    await record.save();
    await record.reload();
    expect(record.state).toEqual("parked");
  });

  it("should persist initial state on dup", async () => {
    const record: any = rbObjDup(await model.create());
    await record.save();
    await record.reload();
    expect(record.state).toEqual("parked");
  });

  it("should use stored values when loading from database", async () => {
    machine.state("idling");
    const record: any = await model.find((await createInState(model, "idling")).id);
    expect(record.state).toEqual("idling");
  });

  it("should use stored values when loading from database with nil state", async () => {
    machine.state(null);
    const record: any = await model.find((await createInState(model, null)).id);
    expect(record.state).toBeNull();
  });
});
