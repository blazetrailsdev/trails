import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { TrafficLight } from "../files/models/traffic-light.js";

describe("TrafficLightCautionTest", () => {
  let light: any;

  beforeEach(() => {
    light = new TrafficLight();
    light.state = "caution";
  });

  it("should use caution color", () => {
    expect(light.color()).toEqual("yellow");
  });

  it("should use caution capture violations", () => {
    expect(light.isCaptureViolations()).toBeTruthy();
  });
});
