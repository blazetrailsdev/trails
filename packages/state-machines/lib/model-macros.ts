import { camelized } from "@blazetrails/ruby-compat/object";
import {
  classMethodNames,
  literalUnion,
  openedMachine,
  parameterOf,
  type MacroMachine,
  type MacroModel,
} from "./macro-machines.js";

const STATE_MACHINES = "@blazetrails/state-machines";
const CLASS_METHODS = `import("${STATE_MACHINES}").StateMachineClassMethods`;

/** @noRailsEquivalent PERMANENT */
export function stateMachine(args: readonly unknown[], model: MacroModel) {
  const machine = openedMachine(args, model);
  const macro = {
    name: "stateMachine",
    type: `${CLASS_METHODS}<{ state: string; event: string }>["stateMachine"]`,
    static: true,
  };
  return [
    { members: args === model.calls[0] ? [macro] : [] },
    ...(machine ? [membersOf(machine, model)] : []),
  ];
}

function membersOf(machine: MacroMachine, model: MacroModel) {
  const { name, ownStates, ownEvents, isWritten, isUnread } = machine;
  const { humanState, humanEvent, state, event } = classMethodNames(machine, model);
  const type = `${CLASS_METHODS}<{ name: ${JSON.stringify(name)}; state: ${state}; event: ${event} }>`;
  const shape = [
    ...(name === "state" ? [] : [`name: ${JSON.stringify(name)}`]),
    ...(["attribute", "namespace", "action"] as const).flatMap((key) =>
      machine[key] === undefined ? [] : [`${key}: ${JSON.stringify(machine[key])}`],
    ),
    `state: ${literalUnion(ownStates)}`,
    `event: ${literalUnion(ownEvents)}`,
  ].join("; ");
  return {
    unlessDefined: true,
    members: [humanState, humanEvent].map((method) => ({
      name: method,
      type: `${type}["${method}"]`,
      static: true,
    })),
    interfaces:
      isWritten || isUnread
        ? []
        : [
            {
              from: STATE_MACHINES,
              name: "StateMachineMethods",
              typeArgument: `{ ${shape} }`,
              repeatable: true,
              members: (methods: string) => widenedMethods(machine, model, methods),
            },
          ],
  };
}

function widenedMethods(
  { name, ownStates, ownEvents }: MacroMachine,
  { superName }: MacroModel,
  methods: string,
) {
  if (superName === undefined) return [];
  const inherited = (method: string): string =>
    parameterOf(`InstanceType<typeof ${superName}>`, method);
  const predicate = `is${camelized(`_${name}`)}`;
  const fire = `fire${camelized(`_${name}`)}Event`;
  return [
    {
      name: predicate,
      type: `(state: ${inherited(predicate)} | ${literalUnion(ownStates)} | null) => boolean`,
    },
    {
      name: fire,
      type: `(event: ${inherited(fire)} | ${literalUnion(ownEvents)}, ...args: unknown[]) => ReturnType<${methods}["${fire}"]>`,
    },
  ];
}
