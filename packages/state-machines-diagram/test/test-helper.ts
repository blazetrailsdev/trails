/* eslint-disable @typescript-eslint/no-explicit-any */
import type {} from "@blazetrails/vitest-matchers";
import { uniq } from "@blazetrails/ruby-compat/array";
import { camelized, rtest } from "@blazetrails/ruby-compat/object";
import type { Machine } from "@blazetrails/state-machines";
import "./ignore-method-conflicts.js";
import "./models/regiment.js";
import "./models/phoenix.js";

export async function performedPairs(klass: any, machineName = "state"): Promise<string[][]> {
  const machine: Machine = klass.stateMachines.get(machineName);
  const attribute = machine.attribute();

  const pairs: string[][] = [];
  for (const state of machine.states.map((it) => it.name).filter((it) => it !== null)) {
    for (const event of machine.events) {
      const object = new klass();
      object[attribute] = state;
      if (!rtest(await object[camelized(event.name)]())) continue;

      pairs.push([state, object[attribute] ?? ""]);
    }
  }
  return uniq(pairs).sort();
}
