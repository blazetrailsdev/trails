/* eslint-disable @typescript-eslint/no-explicit-any */
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export class Phoenix {
  [key: string]: any;
  flame: string | null = null;
  log: string[] = [];
  ritual = true;
  feathers = 3;

  static {
    extend(this, MacroMethods);
    (this as any).stateMachine("flame", { initial: "ember" }, (machine: any) => {
      machine.state("ash");

      machine.beforeTransition("stoke");
      machine.aroundTransition("channel");
      machine.beforeTransition("chant", { if: "isRitual" });
      machine.afterTransition("scatterSparks");
      machine.afterTransition({ on: "rekindle", do: "sing" });

      machine.event("ignite", (event: any) =>
        event.transition(
          { ember: "blaze" },
          { before: "gatherHeat", around: "shield", after: "roar" },
        ),
      );

      machine.event("rekindle", (event: any) => {
        event.transition({ ash: "ember" }, { if: "isFeathersLeft", after: ["hatch", "preen"] });
        event.transition({ ash: "blaze" }, { before: "flare", after: "erupt" });
        event.transition({ blaze: event.same }, { around: "circle" });
      });

      machine.state("blaze", (state: any) =>
        state.transition(
          { to: "ash" },
          { on: "burn_out", around: "smolder", before: "dim", after: "crumble" },
        ),
      );
    });
  }

  constructor() {
    this.initializeStateMachines();
  }

  isRitual() {
    return this.ritual;
  }

  isFeathersLeft() {
    return this.feathers > 0;
  }
}

for (const name of [
  "stoke",
  "chant",
  "scatterSparks",
  "sing",
  "gatherHeat",
  "roar",
  "hatch",
  "preen",
  "flare",
  "erupt",
  "dim",
  "crumble",
]) {
  Phoenix.prototype[name] = function (this: Phoenix) {
    this.log.push(name);
  };
}

for (const name of ["channel", "shield", "circle", "smolder"]) {
  Phoenix.prototype[name] = async function (
    this: Phoenix,
    _transition: unknown,
    block: () => unknown,
  ) {
    this.log.push(`${name} enter`);
    await block();
    this.log.push(`${name} exit`);
  };
}
