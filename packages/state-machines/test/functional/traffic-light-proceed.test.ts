import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { TrafficLight } from "../files/models/traffic-light.js";

describe("TrafficLightProceedTest", () => {
  let light: any;

  beforeEach(() => {
    light = new TrafficLight();
    light.state = "proceed";
  });

  it("should use proceed color", () => {
    expect(light.color()).toEqual("green");
  });

  it("should use proceed capture violations", () => {
    expect(light.isCaptureViolations()).toBeFalsy();
  });
});
