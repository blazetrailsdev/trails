import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { AutoShop } from "../files/models/auto-shop.js";

describe("AutoShopAvailableTest", () => {
  let autoShop: any;

  beforeEach(() => {
    autoShop = new AutoShop();
  });

  it("should be in available state", () => {
    expect(autoShop.state).toEqual("available");
  });

  it("should allow tow vehicle", async () => {
    expect(await autoShop.towVehicle()).toBeTruthy();
  });

  it("should not allow fix vehicle", async () => {
    expect(await autoShop.fixVehicle()).toBeFalsy();
  });
});
