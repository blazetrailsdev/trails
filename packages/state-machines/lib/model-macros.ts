import { camelized } from "@blazetrails/ruby-compat/object";
import {
  classMethodNames,
  literalUnion,
  openedMachine,
  parameterOf,
  type MacroModel,
} from "./macro-machines.js";

const STATE_MACHINES = "@blazetrails/state-machines";
const CLASS_METHODS = `import("${STATE_MACHINES}").StateMachineClassMethods`;

/** @noRailsEquivalent PERMANENT */
export function stateMachine(args: readonly unknown[], model: MacroModel) {
  const macro = {
    name: "stateMachine",
    type: `${CLASS_METHODS}<{ state: string; event: string }>["stateMachine"]`,
    static: true,
  };
  const added = [{ members: args === model.calls[0] ? [macro] : [] }];
  const machine = openedMachine(args, model);
  if (!machine) return added;

  const { name, ownStates, ownEvents, isWritten, isUnread } = machine;
  const { humanState, humanEvent, state, event } = classMethodNames(machine, model);
  const type = `${CLASS_METHODS}<{ name: ${JSON.stringify(name)}; state: ${state}; event: ${event} }>`;
  const classMethods = {
    unlessDefined: true,
    members: [humanState, humanEvent].map((method) => ({
      name: method,
      type: `${type}["${method}"]`,
      static: true,
    })),
  };
  if (isWritten || isUnread) return [...added, classMethods];

  const shape = [
    ...(name === "state" ? [] : [`name: ${JSON.stringify(name)}`]),
    ...(["attribute", "namespace", "action"] as const).flatMap((key) =>
      machine[key] === undefined ? [] : [`${key}: ${JSON.stringify(machine[key])}`],
    ),
    `state: ${literalUnion(ownStates)}`,
    `event: ${literalUnion(ownEvents)}`,
  ].join("; ");
  const predicate = `is${camelized(`_${name}`)}`;
  const fire = `fire${camelized(`_${name}`)}Event`;
  const inherited = (method: string): string =>
    parameterOf(`InstanceType<typeof ${model.superName}>`, method);
  const widened = (methods: string) => [
    {
      name: predicate,
      type: `(state: ${inherited(predicate)} | ${literalUnion(ownStates)} | null) => boolean`,
    },
    {
      name: fire,
      type: `(event: ${inherited(fire)} | ${literalUnion(ownEvents)}, ...args: unknown[]) => ReturnType<${methods}["${fire}"]>`,
    },
  ];
  const methods = {
    from: STATE_MACHINES,
    name: "StateMachineMethods",
    typeArgument: `{ ${shape} }`,
    repeatable: true,
    members: model.superName === undefined ? undefined : widened,
  };
  return [...added, { ...classMethods, interfaces: [methods] }];
}
