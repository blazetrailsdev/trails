import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { Vehicle } from "../../files/models/vehicle.js";
import { VehicleIntegration } from "../../files/integrations/vehicle.js";
import { newClass } from "../../support/new-class.js";

describe("IntegrationMatcherTest", () => {
  beforeEach(() => {
    Integrations.reset();
  });

  it("should return nil if no match found", () => {
    expect(Integrations.match(Vehicle)).toBeNull();
  });

  it("should return integration class if match found", () => {
    Integrations.register(VehicleIntegration);
    expect(Integrations.match(Vehicle)).toEqualRuby(VehicleIntegration);
  });

  it("should return nil if no match found with ancestors", () => {
    const fake: any = newClass();
    expect(Integrations.matchAncestors([fake])).toBeNull();
  });

  it("should return integration class if match found with ancestors", () => {
    const fake: any = newClass();
    Integrations.register(VehicleIntegration);
    expect(Integrations.matchAncestors([fake, Vehicle])).toEqualRuby(VehicleIntegration);
  });
});
