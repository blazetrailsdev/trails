import { camelize, tableize } from "@blazetrails/activesupport";
import { machinesOf, type MacroModel } from "@blazetrails/state-machines/macro-machines.js";

const CONSTANT = Symbol.for("@blazetrails/constant");

type Block = () => readonly { readonly name: string; readonly args: readonly unknown[] }[];
type Options = Readonly<Record<string | symbol, unknown>>;

/** @noRailsEquivalent PERMANENT */
export function stateMachine(args: readonly unknown[], model: MacroModel) {
  const call = model.partialCalls[model.calls.indexOf(args)];
  const block = call.find((arg): arg is Block => typeof arg === "function");
  const machine = machinesOf(model).find(({ calls }) => calls.includes(args));

  const associations: { kind: string; name: string; className: unknown }[] = [];
  const hasMany = (transitionClass: string, className: unknown = transitionClass): void => {
    const name = camelize(tableize(transitionClass).split("/").at(-1)!, false);
    associations.push({ kind: "hasMany", name, className });
  };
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
      const constant = (transitionClass as Options)[CONSTANT];
      if (typeof constant === "string")
        hasMany(constant.slice(constant.lastIndexOf("#") + 1), transitionClass);
    } else if (machine && !machine.isUnread) {
      hasMany(`${model.baseClass}${camelize(machine.attribute ?? machine.name)}Transition`);
    }
  }
  return { associations };
}
