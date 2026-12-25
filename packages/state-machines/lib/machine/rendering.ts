import type { IO } from "@blazetrails/ruby-compat/io";
import type { Machine } from "../machine.js";
import { STDIORenderer, type Renderer } from "../stdio-renderer.js";

export const Rendering = {
  /** @missingRailsCall new — PERMANENT */
  get renderer(): Renderer {
    const machine = this as unknown as Machine;
    return (machine._renderer ??= STDIORenderer);
  },

  draw(this: Machine, options: { io?: IO } = {}): unknown {
    return this.renderer.drawMachine(this, options);
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Rendering, null, "StateMachines::Machine::Rendering"]]);
