import { pluralize } from "@blazetrails/activesupport";
import { camelized } from "@blazetrails/ruby-compat/object";
import {
  classMethodNames,
  machinesOf,
  openedMachine,
  type MacroModel,
} from "@blazetrails/state-machines/macro-machines.js";

/** @noRailsEquivalent PERMANENT */
export function stateMachine(args: readonly unknown[], model: MacroModel) {
  const stringAttributes = machinesOf(model)
    .filter(({ isUnread, states, integerStates }) => {
      return !isUnread && (states.size === 0 || states.size > integerStates.size);
    })
    .map(({ attribute, name }) => attribute ?? name);
  const machine = openedMachine(args, model);
  if (!machine?.isActiveRecord) return { stringAttributes };

  const { state } = classMethodNames(machine, model);
  const { name, plural = pluralize(name) } = machine;
  const suffixes = new Set([name, ...(plural === false ? [] : [plural])]);
  const scopes = ["with", "without"].flatMap((kind) =>
    [...suffixes].map((suffix) => ({
      name: camelized(`${kind}_${suffix}`),
      params: [`...states: (${state} | ${state}[])[]`],
    })),
  );
  return { unlessDefined: true, scopes, stringAttributes };
}
