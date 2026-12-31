import { camelized } from "@blazetrails/ruby-compat/object";

type Args = readonly unknown[];
type Block = () => readonly { readonly name: string; readonly args: Args }[];

interface Options {
  readonly namespace?: unknown;
  readonly createScopes?: unknown;
}

interface Machine {
  readonly namespace?: string;
  readonly createScopes: boolean;
  readonly unread: boolean;
  readonly states: readonly string[];
  readonly events: readonly string[];
}

/** @noRailsEquivalent PERMANENT */
export function aasm(
  args: Args,
  {
    calls,
    inheritedCalls,
  }: { readonly calls: readonly Args[]; readonly inheritedCalls: readonly Args[] },
) {
  if (args !== calls[0]) return {};

  const inherited = new Map<string, Machine>();
  const own = new Map<string, Machine>();
  for (const call of [...inheritedCalls, ...calls]) {
    const rest = [...call];
    const name = typeof rest[0] === "string" ? (rest.shift() as string) : "default";
    const options = (
      typeof rest[0] === "object" && !Array.isArray(rest[0]) ? (rest.shift() ?? {}) : {}
    ) as Options;
    const block = typeof rest[0] === "function" ? (rest[0] as Block)() : [];
    const namespace = options.namespace === true ? name : options.namespace || undefined;
    const isNamespaceRead = namespace === undefined || typeof namespace === "string";
    const above = own.get(name) ?? inherited.get(name);
    const names = (method: string, given: (args: Args) => Args): string[] =>
      block
        .filter((called) => called.name === method)
        .flatMap((called) => given(called.args).flat(Infinity))
        .filter((arg) => typeof arg === "string");
    (inheritedCalls.includes(call) ? inherited : own).set(name, {
      namespace: (isNamespaceRead ? namespace : undefined) ?? above?.namespace,
      createScopes: options.createScopes !== false && above?.createScopes !== false,
      unread:
        !isNamespaceRead ||
        (rest.length > 0 && typeof rest[0] !== "function") ||
        above?.unread === true,
      states: [...new Set([...(own.get(name)?.states ?? []), ...names("state", (all) => all)])],
      events: [
        ...new Set([...(own.get(name)?.events ?? []), ...names("event", (all) => all.slice(0, 1))]),
      ],
    });
  }

  const machines = [...own.values()].filter(({ unread }) => !unread);
  const states = machines.flatMap(({ namespace, createScopes, states }) =>
    states.map((state) => ({
      state,
      createScopes,
      methodName: namespace === undefined ? state : `${namespace}_${state}`,
    })),
  );
  const union = (names: readonly string[]): string =>
    names.map((name) => JSON.stringify(name)).join(" | ") || "never";
  return {
    interfaces: machines
      .filter(({ states, events }) => states.length + events.length > 0)
      .map(({ namespace, states, events }) => ({
        from: "@blazetrails/aasm",
        name: "AASMMethods",
        typeArgument: `{ ${namespace === undefined ? "" : `namespace: ${JSON.stringify(namespace)}; `}state: ${union(states)}; event: ${union(events)} }`,
      })),
    members: [
      { name: "aasm", type: `import("@blazetrails/aasm").AASMClass["aasm"]`, static: true },
      ...states.map(({ state, methodName }) => ({
        name: `STATE_${methodName.toUpperCase()}`,
        type: JSON.stringify(state),
        static: true,
        readonly: true,
      })),
    ],
    scopes: states
      .filter(({ createScopes }) => createScopes)
      .flatMap(({ state, methodName }) =>
        [...new Set([methodName, state])].map((name) => camelized(name)),
      ),
  };
}
