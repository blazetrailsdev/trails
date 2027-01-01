import { pluralize } from "@blazetrails/activesupport";
import { camelized } from "@blazetrails/ruby-compat/object";
import {
  classMethodNames,
  machinesOf,
  openedMachine,
  type MacroMachine,
  type MacroModel,
} from "@blazetrails/state-machines/macro-machines.js";

/** @noRailsEquivalent PERMANENT */
export function stateMachine(args: readonly unknown[], model: MacroModel) {
  const machine = openedMachine(args, model);
  return {
    unlessDefined: true,
    scopes: machine?.isActiveRecord ? scopesOf(machine, model) : [],
    stringAttributes: machinesOf(model)
      .filter(({ isUnread, states, integerStates }) => {
        return !isUnread && (states.size === 0 || states.size > integerStates.size);
      })
      .map(({ attribute, name }) => attribute ?? name),
  };
}

function scopesOf(machine: MacroMachine, model: MacroModel) {
  const { state } = classMethodNames(machine, model);
  const { name, plural = pluralize(name) } = machine;
  const suffixes = new Set([name, ...(plural === false ? [] : [plural])]);
  return ["with", "without"].flatMap((kind) =>
    [...suffixes].map((suffix) => ({
      name: camelized(`${kind}_${suffix}`),
      params: [`...states: (${state} | ${state}[])[]`],
    })),
  );
}
