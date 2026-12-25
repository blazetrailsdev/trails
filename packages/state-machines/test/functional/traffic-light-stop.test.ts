import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { TrafficLight } from "../files/models/traffic-light.js";

describe("TrafficLightStopTest", () => {
  let light: any;

  beforeEach(() => {
    light = new TrafficLight();
    light.state = "stop";
  });

  it("should use stop color", () => {
    expect(light.color()).toEqual("red");
  });

  it("should pass arguments through", () => {
    expect(light.color("toUpperCase")).toEqual("RED");
  });

  it("should pass block through", () => {
    const color: any = light.color(undefined, (value: any) => value.toUpperCase());
    expect(color).toEqual("RED");
  });

  it("should use stop capture violations", () => {
    expect(light.isCaptureViolations()).toBeTruthy();
  });
});
