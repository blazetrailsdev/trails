import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { addColumn, newModel, registerConst, useModels } from "./test-helper.js";

useModels();

describe("MachineWithEventAttributesOnAutosaveTest", () => {
  let vehicleModel: any;
  let ownerModel: any;
  let owner: any;
  let vehicle: any;

  beforeEach(async () => {
    vehicleModel = await newModel("vehicle", async (klass: any) => {
      await addColumn(klass, "owner_id", "integer");
    });
    registerConst("Vehicle", vehicleModel);
    ownerModel = await newModel("owner");
    registerConst("Owner", ownerModel);
    const machine: any = new Machine(vehicleModel, { initial: "parked" });
    machine.event("ignite", (event: any) => {
      event.transition({ parked: "idling" });
    });
    owner = await ownerModel.create();
    vehicle = await vehicleModel.create({ owner_id: owner.id });
  });

  it("should persist has one autosave", async () => {
    ownerModel.hasOne("vehicle", {
      className: "Vehicle",
      autosave: true,
    });
    (await owner.vehicle).stateEvent = "ignite";
    await owner.save();
    await vehicle.reload();
    expect(vehicle.state).toEqual("idling");
  });

  it("should persist has many autosave", async () => {
    ownerModel.hasMany("vehicles", {
      className: "Vehicle",
      autosave: true,
    });
    (await owner.vehicles.toA())[0].stateEvent = "ignite";
    await owner.save();
    await vehicle.reload();
    expect(vehicle.state).toEqual("idling");
  });
});
