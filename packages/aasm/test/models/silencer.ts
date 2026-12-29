import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class Silencer extends Example {
  static {
    include(this, AASM);
  }

  static {
    this.aasm({ whinyTransitions: true });
  }

  static {
    this.aasm({ whinyTransitions: false }, (aasm) => {
      aasm.state("silent", { initial: true });
      aasm.state("crying");
      aasm.state("smiling");

      aasm.event("cry", (event) => {
        event.transitions({ from: "silent", to: "crying" });
      });

      aasm.event("smile", (event) => {
        event.transitions({ from: "crying", to: "smiling" });
      });

      aasm.event("smile_any", (event) => {
        event.transitions({ to: "smiling" });
      });
    });
  }
}
