import { Machine } from "./machine.js";
import type { MachineBlock, MachineOptions } from "./machine/configuration.js";

type Args =
  | [name: string, options?: MachineOptions, block?: MachineBlock]
  | [name: string, block: MachineBlock]
  | [options: MachineOptions, block?: MachineBlock]
  | [block?: MachineBlock];

export const MacroMethods = {
  stateMachine(this: object, ...args: Args): Machine {
    return Machine.findOrCreate(this, ...args);
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => MacroMethods, null, "StateMachines::MacroMethods"]]);
