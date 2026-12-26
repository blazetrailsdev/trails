import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { addColumn, newModel, registerConst, useModels } from "./test-helper.js";

useModels();

describe("MachineWithScopesAndJoinsTest", () => {
  let company: any;
  let vehicle: any;
  let vehicleMachine: any;
  let ford: any;
  let mustang: any;

  beforeEach(async () => {
    company = await newModel("company");
    registerConst("Company", company);
    vehicle = await newModel("vehicle", async (klass: any) => {
      await addColumn(klass, "company_id", "integer");
      klass.belongsTo("company", { className: "Company" });
    });
    registerConst("Vehicle", vehicle);
    new Machine(company, { initial: "active" });
    vehicleMachine = new Machine(vehicle, { initial: "parked" });
    vehicleMachine.state("idling");
    ford = await company.create();
    mustang = await vehicle.create({ company: ford });
  });

  it("should find records in with scope", async () => {
    expect(
      await vehicle
        .withStates("parked")
        .joins(":company")
        .where(`${company.tableName}.state = 'active'`)
        .toA(),
    ).toEqualRuby([mustang]);
  });

  it("should find records in without scope", async () => {
    expect(
      await vehicle
        .withoutStates("idling")
        .joins(":company")
        .where(`${company.tableName}.state = 'active'`)
        .toA(),
    ).toEqualRuby([mustang]);
  });
});
