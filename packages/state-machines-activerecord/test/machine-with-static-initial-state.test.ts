import { beforeEach, describe, expect, it } from "vitest";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { Machine } from "@blazetrails/state-machines";
import {
  addColumn,
  attrAccessor,
  createInState,
  newModel,
  registerConst,
  useModels,
} from "./test-helper.js";

useModels();

describe("MachineWithStaticInitialStateTest", () => {
  let model: any;
  let machine: any;

  beforeEach(async () => {
    model = await newModel("vehicle", (klass: any) => {
      attrAccessor(klass, "value");
    });
    machine = new Machine(model, { initial: "parked" });
  });

  it("should set initial state on created object", () => {
    const record: any = new model();
    expect(record.state).toEqual("parked");
  });

  it("should set initial state with nil attributes", () => {
    const record: any = new model(null);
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

  it("should set initial state before setting attributes", () => {
    ((klass: any) => {
      attrAccessor(klass, "stateDuringSetter");
      Object.defineProperty(klass.prototype, "value", {
        set(this: any, _value: any) {
          this.stateDuringSetter = this.state;
        },
        configurable: true,
      });
    })(model);
    const record: any = new model();
    record.value = 1;
    expect(record.stateDuringSetter).toEqual("parked");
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

  it("should use stored values when loading for many association", async () => {
    machine.state("idling");
    await addColumn(model, "owner_id", "integer");
    await model.resetColumnInformation();
    registerConst("Vehicle", model);
    const ownerModel: any = await newModel("owner", (klass: any) => {
      klass.hasMany("vehicles", { className: "Vehicle" });
    });
    registerConst("Owner", ownerModel);
    const owner: any = await ownerModel.create();
    await createInState(model, "idling", { owner_id: owner.id });
    expect((await owner.vehicles.toA())[0].state).toEqual("idling");
  });

  it("should use stored values when loading for one association", async () => {
    machine.state("idling");
    await addColumn(model, "owner_id", "integer");
    await model.resetColumnInformation();
    registerConst("Vehicle", model);
    const ownerModel: any = await newModel("owner", (klass: any) => {
      klass.hasOne("vehicle", { className: "Vehicle" });
    });
    registerConst("Owner", ownerModel);
    const owner: any = await ownerModel.create();
    await createInState(model, "idling", { owner_id: owner.id });
    expect((await owner.vehicle).state).toEqual("idling");
  });

  it("should use stored values when loading for belongs to association", async () => {
    machine.state("idling");
    registerConst("Vehicle", model);
    const driverModel: any = await newModel("driver", async (klass: any) => {
      await addColumn(klass, "vehicle_id", "integer");
      klass.belongsTo("vehicle", { className: "Vehicle" });
    });
    registerConst("Driver", driverModel);
    const record: any = await createInState(model, "idling");
    const driver: any = await driverModel.create({ vehicle_id: record.id });
    expect((await driver.vehicle).state).toEqual("idling");
  });
});
