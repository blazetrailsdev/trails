import { camelize, tableize } from "@blazetrails/activesupport";
import {
  machinesOf,
  readCall,
  type MacroModel,
} from "@blazetrails/state-machines/macro-machines.js";

const CONSTANT = Symbol.for("@blazetrails/constant");

type Block = () => readonly { readonly name: string; readonly args: readonly unknown[] }[];
type Options = Readonly<Record<string | symbol, unknown>>;

/** @noRailsEquivalent PERMANENT */
export function stateMachine(args: readonly unknown[], model: MacroModel) {
  const call = model.partialCalls[model.calls.indexOf(args)];
  const block = call.find((arg): arg is Block => typeof arg === "function");
  const { name } = readCall(call);
  const machines = machinesOf(model);
  const machine = name === undefined ? machines[0] : machines.find((m) => m.name === name);

  const members: { name: string; type: string }[] = [];
  const associations: { kind: string; name: string; className: string }[] = [];
  for (const {
    name: method,
    args: [options = {}],
  } of block?.() ?? []) {
    if (method !== "auditTrail") continue;
    if (typeof options !== "object" || options === null) continue;
    if (Object.getOwnPropertySymbols(options).length > 0) continue;
    const { class: transitionClass, ownerClass } = options as Options;
    if (ownerClass != null) continue;
    if (transitionClass != null) {
      const className = (transitionClass as Options)[CONSTANT];
      if (typeof className !== "string") continue;
      const type = `import("@blazetrails/activerecord").AssociationProxy<${className}>`;
      members.push({ name: camelize(tableize(className), false), type });
    } else if (machine && !machine.isUnread) {
      const className = `${model.baseClass}${camelize(machine.attribute ?? machine.name)}Transition`;
      associations.push({ kind: "hasMany", name: camelize(tableize(className), false), className });
    }
  }
  return { members, associations };
}
