import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { AutoShop } from "../files/models/auto-shop.js";

describe("AutoShopBusyTest", () => {
  let autoShop: any;

  beforeEach(async () => {
    autoShop = new AutoShop();
    await autoShop.towVehicle();
  });

  it("should be in busy state", () => {
    expect(autoShop.state).toEqual("busy");
  });

  it("should have incremented number of customers", () => {
    expect(autoShop.numCustomers).toEqual(1);
  });

  it("should not allow tow vehicle", async () => {
    expect(await autoShop.towVehicle()).toBeFalsy();
  });

  it("should allow fix vehicle", async () => {
    expect(await autoShop.fixVehicle()).toBeTruthy();
  });
});
