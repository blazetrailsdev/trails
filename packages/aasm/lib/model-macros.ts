import { camelized } from "@blazetrails/ruby-compat/object";

const AASM = "@blazetrails/aasm";

interface Machine {
  name: string;
  namespace?: string;
  createScopes: boolean;
  states: string[];
  events: string[];
  unread: boolean;
}

type Block = () => readonly { readonly name: string; readonly args: readonly unknown[] }[];

function namesIn(args: readonly unknown[]): string[] {
  return args.flatMap((arg) =>
    typeof arg === "string" ? [arg] : Array.isArray(arg) ? namesIn(arg) : [],
  );
}

function readMachine(args: readonly unknown[]): Machine {
  const rest = [...args];
  const name = typeof rest[0] === "string" ? (rest.shift() as string) : "default";
  const isHash = typeof rest[0] === "object" && rest[0] !== null && !Array.isArray(rest[0]);
  const options = (isHash ? rest.shift() : {}) as { namespace?: unknown; createScopes?: unknown };
  const calls = typeof rest[0] === "function" ? (rest[0] as Block)() : undefined;
  const namespace = options.namespace === true ? name : options.namespace || undefined;
  const isRead = namespace === undefined || typeof namespace === "string";
  return {
    name,
    namespace: isRead ? namespace : undefined,
    createScopes: options.createScopes !== false,
    states: (calls ?? []).flatMap((call) => (call.name === "state" ? namesIn(call.args) : [])),
    events: (calls ?? []).flatMap((call) =>
      call.name === "event" ? namesIn(call.args.slice(0, 1)) : [],
    ),
    unread: (rest.length > 0 && calls === undefined) || !isRead,
  };
}

function machinesOf(
  calls: readonly (readonly unknown[])[],
  inheritedCalls: readonly (readonly unknown[])[],
): Machine[] {
  const machines = new Map<string, Machine & { isOwn: boolean }>();
  const open = (args: readonly unknown[], isOwn: boolean): void => {
    const call = readMachine(args);
    const above = machines.get(call.name);
    machines.set(call.name, {
      name: call.name,
      namespace: call.namespace ?? above?.namespace,
      createScopes: call.createScopes && above?.createScopes !== false,
      states: isOwn ? [...new Set([...(above?.states ?? []), ...call.states])] : [],
      events: isOwn ? [...new Set([...(above?.events ?? []), ...call.events])] : [],
      unread: call.unread || above?.unread === true,
      isOwn,
    });
  };
  for (const args of inheritedCalls) open(args, false);
  for (const args of calls) open(args, true);
  return [...machines.values()].filter((machine) => machine.isOwn && !machine.unread);
}

function literalUnion(names: readonly string[]): string {
  return names.map((name) => JSON.stringify(name)).join(" | ") || "never";
}

/** @noRailsEquivalent PERMANENT */
export function aasm(
  args: readonly unknown[],
  model: {
    readonly calls: readonly (readonly unknown[])[];
    readonly inheritedCalls: readonly (readonly unknown[])[];
  },
) {
  if (args !== model.calls[0]) return {};
  const machines = machinesOf(model.calls, model.inheritedCalls);
  const qualified = ({ namespace }: Machine, state: string): string =>
    namespace === undefined ? state : `${namespace}_${state}`;
  return {
    interfaces: machines
      .filter(({ states, events }) => states.length + events.length > 0)
      .map(({ namespace, states, events }) => {
        const shape = [
          ...(namespace === undefined ? [] : [`namespace: ${JSON.stringify(namespace)}`]),
          `state: ${literalUnion(states)}`,
          `event: ${literalUnion(events)}`,
        ];
        return { from: AASM, name: "AASMMethods", typeArgument: `{ ${shape.join("; ")} }` };
      }),
    members: [
      { name: "aasm", type: `import("${AASM}").AASMClass["aasm"]`, static: true },
      ...machines.flatMap((machine) =>
        machine.states.map((state) => ({
          name: `STATE_${qualified(machine, state).toUpperCase()}`,
          type: JSON.stringify(state),
          static: true,
          readonly: true,
        })),
      ),
    ],
    scopes: machines
      .filter(({ createScopes }) => createScopes)
      .flatMap((machine) =>
        machine.states.flatMap((state) => [
          ...new Set([camelized(qualified(machine, state)), camelized(state)]),
        ]),
      ),
  };
}
