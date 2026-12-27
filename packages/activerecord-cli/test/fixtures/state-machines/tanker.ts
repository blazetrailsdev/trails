import Heavy from "./heavy-truck.js";

export class Tanker extends Heavy {
  static {
    this.stateMachine((machine) => {
      machine.event("leak", (event) => event.transition({ loaded: "leaking" }));
    });
    this.stateMachine("alarm_state", (machine) => {
      machine.event("mute", (event) => event.transition({ active: "muted" }));
    });
  }
}
