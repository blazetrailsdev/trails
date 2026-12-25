import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Driver } from "../files/models/driver.js";

describe("DriverNonstandardTest", () => {
  let driver: any;
  let events: any;

  beforeEach(() => {
    driver = new Driver();
    events = (Driver as any).stateMachine().events;
  });

  it("should have", async () => {
    expect((await events.transitionsFor(driver)).length).toEqual(1);
  });
});
