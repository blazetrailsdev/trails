import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { HybridCar } from "../files/models/hybrid-car.js";

describe("HybridCarTest", () => {
  let hybridCar: any;

  beforeEach(() => {
    hybridCar = new HybridCar();
  });

  it("should accept positional argument", async () => {
    expect(await hybridCar.goGreen("eco")).toBeTruthy();
    expect(hybridCar.isElectric()).toBeTruthy();
    expect(hybridCar.propulsion_mode).toEqual("electric");
    expect(hybridCar.drivingProfile).toEqual("eco");
  });

  it("should accept keyword argument", async () => {
    expect(await hybridCar.goGas({ drivingProfile: "sport" })).toBeTruthy();
    expect(hybridCar.isGas()).toBeTruthy();
    expect(hybridCar.propulsion_mode).toEqual("gas");
    expect(hybridCar.drivingProfile).toEqual("sport");
  });

  it("should accept positional and keyword arguments", async () => {
    expect(
      await hybridCar.goBackInTime(1995, undefined, { drivingProfile: "1.21 gigawatts" }),
    ).toBeTruthy();
    expect(hybridCar.isFluxCapacitor()).toBeTruthy();
    expect(hybridCar.targetYear).toEqual(1995);
    expect(hybridCar.propulsion_mode).toEqual("flux_capacitor");
    expect(hybridCar.drivingProfile).toEqual("1.21 gigawatts");
  });

  it("should accept positional arguments in unsafe method", async () => {
    expect(await hybridCar.goGreenBang("eco")).toBeTruthy();
    expect(hybridCar.isElectric()).toBeTruthy();
    expect(hybridCar.propulsion_mode).toEqual("electric");
    expect(hybridCar.drivingProfile).toEqual("eco");
  });

  it("should accept keyword argument in unsafe method", async () => {
    expect(await hybridCar.goGasBang({ drivingProfile: "sport" })).toBeTruthy();
    expect(hybridCar.isGas()).toBeTruthy();
    expect(hybridCar.propulsion_mode).toEqual("gas");
    expect(hybridCar.drivingProfile).toEqual("sport");
  });

  it("should accept positional and keyword arguments in unsafe method", async () => {
    expect(
      await hybridCar.goBackInTimeBang(1995, undefined, { drivingProfile: "1.21 gigawatts" }),
    ).toBeTruthy();
    expect(hybridCar.isFluxCapacitor()).toBeTruthy();
    expect(hybridCar.targetYear).toEqual(1995);
    expect(hybridCar.propulsion_mode).toEqual("flux_capacitor");
    expect(hybridCar.drivingProfile).toEqual("1.21 gigawatts");
  });

  it("should accept hashes as option", async () => {
    expect(
      await hybridCar.teleport("wakanda", { engine: "nuclear" }, { world: "parallel" }),
    ).toBeTruthy();
    expect(hybridCar.destination).toEqual("wakanda");
    expect(hybridCar.energySource).toEqual({ engine: "nuclear" });
    expect(hybridCar.universe).toEqual({ world: "parallel" });
  });
});
