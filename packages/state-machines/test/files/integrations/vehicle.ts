import { classModule, include } from "@blazetrails/ruby-compat/include";
import { Vehicle } from "../models/vehicle.js";
import { Base } from "@blazetrails/state-machines/integrations/base";

export class VehicleIntegration {
  static readonly [classModule] = true;
  static matchingAncestors() {
    return [Vehicle];
  }
}
include(VehicleIntegration, Base);
