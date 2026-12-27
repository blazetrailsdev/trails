import { STDOUT } from "@blazetrails/ruby-compat/io";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { rbInspect, rbModName, rbObjAsString } from "@blazetrails/ruby-compat/object";
import type { Branch } from "./branch.js";
import type { Event } from "./event.js";
import type { Machine } from "./machine.js";
import { AllMatcher, BlacklistMatcher, LoopbackMatcher, type Matcher } from "./matcher.js";
import type { IO, StateName } from "./namespaces.js";
import type { State } from "./state.js";

/** @noRailsEquivalent PERMANENT */
export interface DrawOptions {
  io?: IO;
  [option: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface Renderer {
  drawMachine(machine: Machine, options?: DrawOptions): unknown;
  drawEvent(event: Event, graph: unknown, options?: DrawOptions, io?: IO): unknown;
  drawBranch(
    branch: Branch,
    graph: unknown,
    event: Event,
    validStates?: readonly StateName[],
    io?: IO,
  ): unknown;
  drawState(state: State, graph: unknown, options?: DrawOptions, io?: IO): unknown;
}

export const STDIORenderer = {
  drawMachine(machine: Machine, { io = STDOUT, ...keywordHash }: DrawOptions = {}): void {
    rbGetKwargs(keywordHash, []);
    STDIORenderer.drawClass({ machine, io });
    STDIORenderer.drawStates({ machine, io });
    STDIORenderer.drawEvents({ machine, io });
  },

  drawClass({ machine, io = STDOUT }: { machine: Machine; io?: IO }): void {
    io.puts(`Class: ${rbModName(machine.ownerClass) ?? ""}`);
  },

  drawStates({ machine, io = STDOUT }: { machine: Machine; io?: IO }): void {
    io.puts("  States:");
    if (machine.states.length === 0) {
      io.puts("    - None");
    } else {
      machine.states.each((state) => {
        io.puts(`    - ${state.name ?? ""}`);
      });
    }
  },

  drawEvent(event: Event, _graph: unknown, options: { io?: IO } = {}, io: IO = STDOUT): void {
    io = options.io ?? io;
    io.puts(`  Event: ${event.name}`);
  },

  drawBranch(
    branch: Branch,
    _graph: unknown,
    _event: Event,
    _validStates: readonly StateName[] = [],
    io: IO = STDOUT,
  ): void {
    io.puts(`  Branch: ${rbInspect(branch)}`);
  },

  drawState(state: State, _graph: unknown, options: { io?: IO } = {}, io: IO = STDOUT): void {
    io = options.io ?? io;
    io.puts(`  State: ${state.name ?? ""}`);
  },

  drawEvents({ machine, io = STDOUT }: { machine: Machine; io?: IO }): void {
    io.puts("  Events:");
    if (machine.events.length === 0) {
      io.puts("    - None");
    } else {
      machine.events.each((event) => {
        io.puts(`    - ${event.name}`);
        for (const branch of event.branches) {
          for (const requirement of branch.stateRequirements) {
            let out = "      - ";
            out += `${STDIORenderer.drawRequirement(requirement.from)} => ${STDIORenderer.drawRequirement(requirement.to)}`;
            if (branch.ifCondition) out += ` IF ${rbObjAsString(branch.ifCondition)}`;
            if (branch.unlessCondition) out += ` UNLESS ${rbObjAsString(branch.unlessCondition)}`;
            for (const [kind, conditions] of Object.entries(branch.stateGuards)) {
              out += ` ${kind.replace(/[A-Z]/g, "_$&").toUpperCase()} ${Object.entries(conditions)
                .map(([name, state]) => `${name}: ${state}`)
                .join(", ")}`;
            }
            io.puts(out);
          }
        }
      });
    }
  },

  drawRequirement(requirement: Matcher): string {
    if (requirement instanceof BlacklistMatcher) {
      return `ALL EXCEPT ${requirement.values.join(", ")}`;
    } else if (requirement instanceof AllMatcher) {
      return "ALL";
    } else if (requirement instanceof LoopbackMatcher) {
      return "SAME";
    } else {
      return requirement.values.join(", ");
    }
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => STDIORenderer, null, "StateMachines::STDIORenderer"]]);
