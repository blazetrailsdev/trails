import { Vehicle } from "./vehicle.js";

export default class Car extends Vehicle {
  async honk(): Promise<string> {
    return "beep";
  }

  static {
    this.stateMachine((machine) => {
      machine.event("honk", (event) => event.transition({ idling: "honking" }));
      machine.event("drift", (event) => event.transition({ idling: "drifting" }));
    });
  }
}
