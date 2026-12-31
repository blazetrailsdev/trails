import { camelized } from "@blazetrails/ruby-compat/object";

type Args = readonly unknown[];
type Block = () => readonly { readonly name: string; readonly args: Args }[];

interface Options {
  readonly namespace?: unknown;
  readonly createScopes?: unknown;
}

/** @noRailsEquivalent PERMANENT */
export function aasm(
  args: Args,
  {
    calls,
    inheritedCalls,
  }: { readonly calls: readonly Args[]; readonly inheritedCalls: readonly Args[] },
) {
  if (args !== calls[0]) return [];

  const configs = new Map<string, { namespace: unknown; createScopes: boolean }>();
  const shapes = new Map<
    string,
    { namespace?: string; states: Set<string>; events: Set<string> }
  >();
  const states: { name: string; methodName: string; createScopes: boolean }[] = [];
  for (const call of [...inheritedCalls, ...calls]) {
    const rest = [...call];
    const machineName = typeof rest[0] === "string" ? (rest.shift() as string) : "default";
    const config = configs.get(machineName) ?? { namespace: false, createScopes: true };
    configs.set(machineName, config);
    if (typeof rest[0] === "object" || rest[0] === undefined) {
      const options = (rest.shift() ?? {}) as Options;
      if ("namespace" in options) config.namespace = options.namespace;
      if ("createScopes" in options) config.createScopes = Boolean(options.createScopes);
    } else if (typeof rest[0] !== "function") {
      config.namespace = rest[0];
    }
    if (config.namespace === true) config.namespace = machineName;
    if (inheritedCalls.includes(call) || typeof config.namespace === "symbol") continue;

    const namespace = typeof config.namespace === "string" ? config.namespace : undefined;
    const key = JSON.stringify([machineName, namespace]);
    const shape = shapes.get(key) ?? { namespace, states: new Set(), events: new Set() };
    shapes.set(key, shape);
    for (const { name: method, args } of typeof rest[0] === "function"
      ? (rest[0] as Block)()
      : []) {
      const given = method === "state" ? args : method === "event" ? args.slice(0, 1) : [];
      for (const name of given.flat(Infinity)) {
        if (typeof name !== "string") continue;
        shape[method === "state" ? "states" : "events"].add(name);
        if (method !== "state") continue;
        const methodName = namespace === undefined ? name : `${namespace}_${name}`;
        states.push({ name, methodName, createScopes: config.createScopes });
      }
    }
  }

  const union = (names: ReadonlySet<string>): string =>
    [...names].map((name) => JSON.stringify(name)).join(" | ") || "never";
  return [
    {
      unlessDefined: true,
      interfaces: [...shapes.values()]
        .filter(({ states, events }) => states.size + events.size > 0)
        .map(({ namespace, states, events }) => ({
          from: "@blazetrails/aasm",
          name: "AASMMethods",
          typeArgument: `{ ${namespace === undefined ? "" : `namespace: ${JSON.stringify(namespace)}; `}state: ${union(states)}; event: ${union(events)} }`,
        })),
      members: [
        { name: "aasm", type: `import("@blazetrails/aasm").AASMClass["aasm"]`, static: true },
      ],
    },
    ...states.map(({ name, methodName, createScopes }) => ({
      unlessDefined: true,
      members: [
        {
          name: `STATE_${methodName.toUpperCase()}`,
          type: JSON.stringify(name),
          static: true,
          readonly: true,
        },
      ],
      scopes: createScopes ? [camelized(methodName), camelized(name)] : [],
    })),
  ];
}
