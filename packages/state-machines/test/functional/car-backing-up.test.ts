import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Car } from "../files/models/car.js";

describe("CarBackingUpTest", () => {
  let car: any;

  beforeEach(async () => {
    car = new Car();
    await car.reverse();
  });

  it("should be in backing up state", () => {
    expect(car.state).toEqual("backing_up");
  });

  it("should allow park", async () => {
    expect(await car.park()).toBeTruthy();
  });

  it("should not allow ignite", async () => {
    expect(await car.ignite()).toBeFalsy();
  });

  it("should allow idle", async () => {
    expect(await car.idle()).toBeTruthy();
  });

  it("should allow shift up", async () => {
    expect(await car.shiftUp()).toBeTruthy();
  });

  it("should not allow shift down", async () => {
    expect(await car.shiftDown()).toBeFalsy();
  });

  it("should not allow crash", async () => {
    expect(await car.crash()).toBeFalsy();
  });

  it("should not allow repair", async () => {
    expect(await car.repair()).toBeFalsy();
  });

  it("should not allow reverse", async () => {
    expect(await car.reverse()).toBeFalsy();
  });
});
