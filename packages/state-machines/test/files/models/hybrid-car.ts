import { Vehicle } from "./vehicle.js";
import { extend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export class HybridCar extends Vehicle {
  drivingProfile: any = null;
  targetYear: any = null;
  energySource: any = null;
  universe: any = null;
  destination: any = null;
  static {
    extend(this, MacroMethods);
    (this as any).stateMachine("propulsion_mode", { initial: "gas" }, (machine: any) => {
      machine.event("go_green", (event: any) => {
        event.transition({ electric: "electric" });
        event.transition({ flux_capacitor: "electric" });
        event.transition({ gas: "electric" });
      });
      machine.event("go_gas", (event: any) => {
        event.transition({ electric: "gas" });
        event.transition({ flux_capacitor: "gas" });
        event.transition({ gas: "gas" });
      });
      machine.event("go_back_in_time", (event: any) => {
        event.transition({ electric: "flux_capacitor" });
        event.transition({ flux_capacitor: "flux_capacitor" });
        event.transition({ gas: "flux_capacitor" });
      });
      machine.event("teleport", (event: any) => {
        event.transition({ electric: "teleported" });
        event.transition({ flux_capacitor: "teleported" });
        event.transition({ gas: "teleported" });
      });
    });
  }
  goGreen(drivingProfile: any = null) {
    if (drivingProfile) {
      this.drivingProfile = drivingProfile;
    }
    return rbCallSuper(this, HybridCar.prototype.goGreen);
  }
  goGas({ drivingProfile }: any) {
    this.drivingProfile = drivingProfile;
    return rbCallSuper(this, HybridCar.prototype.goGas);
  }
  goBackInTime(targetYear: any, _fluxCapacitorSetting: any = {}, { drivingProfile }: any) {
    this.targetYear = targetYear;
    this.drivingProfile = drivingProfile;
    return rbCallSuper(this, HybridCar.prototype.goBackInTime);
  }
  async teleport(destination: any, energySettings: any, universeSettings: any) {
    this.destination = destination;
    this.energySource = energySettings;
    this.universe = universeSettings;
    return await rbCallSuper(this, HybridCar.prototype.teleport);
  }
}
