import { camelized } from "@blazetrails/ruby-compat/object";

const UNKNOWN = Symbol.for("@blazetrails/unknown-argument");
const METHOD_CALL = Symbol.for("@blazetrails/method-call");
const CONSTANT = Symbol.for("@blazetrails/constant");

type Args = readonly unknown[];
type Block = () => readonly { readonly name: string; readonly args: Args }[];
type Options = Readonly<Record<string | symbol, unknown>>;

interface MacroClass {
  readonly partialCalls: readonly Args[];
  readonly writtenInterfaces: readonly { readonly name: string; readonly shape?: Options }[];
}

/** @noRailsEquivalent PERMANENT */
export interface MacroModel extends MacroClass {
  readonly className: string;
  readonly superName?: string;
  readonly baseClass: string;
  readonly calls: readonly Args[];
  readonly superclasses: readonly MacroClass[];
}

interface Call {
  readonly states: Set<string>;
  readonly events: Set<string>;
  readonly integerStates: Set<string>;
  readonly name?: string;
  readonly attribute?: string;
  readonly namespace?: string;
  readonly action?: string;
  readonly plural?: string | false;
  readonly isActiveRecord: boolean;
  readonly isUnread: boolean;
}

/** @noRailsEquivalent PERMANENT */
export interface MacroMachine extends Call {
  readonly name: string;
  readonly ownStates: readonly string[];
  readonly ownEvents: readonly string[];
  readonly isWritten: boolean;
  readonly calls: readonly Args[];
}

const ANY = "*";
const STATE_KEYS = ["from", "to", "exceptFrom", "exceptTo"];
const EVENT_KEYS = ["on", "exceptOn"];
const GUARD_KEYS = [
  "if",
  "unless",
  "ifState",
  "unlessState",
  "ifAllStates",
  "unlessAllStates",
  "ifAnyState",
  "unlessAnyState",
];
const CONDITION_KEYS = [...GUARD_KEYS, "before", "around", "after", "do"];
const CALLBACK_KEYS = [
  ...EVENT_KEYS,
  ...GUARD_KEYS,
  "do",
  "bindToObject",
  "terminator",
  "afterCommit",
];

/** @noRailsEquivalent PERMANENT */
export function machinesOf(model: MacroModel): MacroMachine[] {
  const optionsOf = (arg: unknown): Options | undefined =>
    typeof arg === "object" &&
    arg !== null &&
    !Array.isArray(arg) &&
    !(METHOD_CALL in arg) &&
    !(CONSTANT in arg)
      ? (arg as Options)
      : undefined;

  const argsOf = (arg: unknown, callee: string): Args => {
    if (typeof arg !== "object" || arg === null || !(METHOD_CALL in arg)) return [];
    const { name, args } = arg[METHOD_CALL] as { name: string; args: Args };
    return name === callee ? args : [];
  };

  function addNames(out: Set<string>, arg: unknown): void {
    if (typeof arg === "string") out.add(arg);
    else if (Array.isArray(arg)) for (const each of arg) addNames(out, each);
    else for (const excluded of argsOf(arg, "except").slice(0, 1)) addNames(out, excluded);
  }

  function addRequirements(out: Set<string>, arg: unknown, reserved: readonly string[]): void {
    addNames(out, argsOf(arg, "Map")[0]);
    const options = optionsOf(arg);
    if (!options) return;
    const isExplicit = STATE_KEYS.some((key) => key in options);
    for (const [key, value] of Object.entries(options)) {
      if (isExplicit ? !STATE_KEYS.includes(key) : reserved.includes(key)) continue;
      if (!isExplicit) out.add(key);
      addNames(out, value);
    }
    if (!isExplicit) addNames(out, options[UNKNOWN]);
  }

  function writtenMachines({ writtenInterfaces }: MacroClass): Map<string, Call> {
    const written = writtenInterfaces.filter(({ name }) => name === "StateMachineMethods");
    return new Map(
      written.map(({ shape }) => {
        const read = (key: string) => (typeof shape?.[key] === "string" ? shape[key] : undefined);
        const name =
          shape === undefined || shape.name === UNKNOWN ? ANY : (read("name") ?? "state");
        const [attribute, namespace, action] = ["attribute", "namespace", "action"].map(read);
        const isUnread =
          name === ANY ||
          Object.entries(shape!).some(
            ([key, value]) => value === UNKNOWN && !["state", "event"].includes(key),
          );
        return [
          name,
          {
            states: new Set<string>(),
            events: new Set<string>(),
            integerStates: new Set<string>(),
            name,
            attribute,
            namespace,
            action,
            isActiveRecord: false,
            isUnread,
          },
        ];
      }),
    );
  }

  function readCalls(klass: MacroClass): Call[] {
    const calls = klass.partialCalls.map((partialCall): Call => {
      const args = [...partialCall];
      const isNamed = args.length > 0 && !optionsOf(args[0]) && typeof args[0] !== "function";
      const name = isNamed ? args.shift() : undefined;
      const options = optionsOf(args[0]);
      if (options) args.shift();
      const isRead = options !== undefined || args.length === 0 || typeof args[0] === "function";
      const block = args.find((arg) => typeof arg === "function") as Block | undefined;

      const states = new Set<string>();
      const events = new Set<string>();
      const integerStates = new Set<string>();
      if (block || args.length === 0) addNames(states, options?.initial);
      for (const { name, args } of block?.() ?? []) {
        const last = args.at(-1);
        const transitions = (typeof last === "function" ? (last as Block)() : []).filter(
          (call) => call.name === "transition",
        );
        switch (name) {
          case "state":
          case "otherStates":
            addNames(states, args);
            if (args.some((arg) => Number.isInteger(optionsOf(arg)?.value)))
              addNames(integerStates, args);
            for (const arg of transitions.flatMap((call) => call.args)) {
              for (const key of STATE_KEYS) addNames(states, optionsOf(arg)?.[key]);
              addNames(events, optionsOf(arg)?.on);
            }
            break;
          case "event":
          case "on":
            addNames(events, args);
            for (const call of transitions) addRequirements(states, call.args[0], CONDITION_KEYS);
            break;
          case "transition": {
            const on = optionsOf(args[1])?.on;
            addNames(events, on ?? optionsOf(args[0])?.on);
            addRequirements(
              states,
              args[0],
              on ? CONDITION_KEYS : [...EVENT_KEYS, ...CONDITION_KEYS],
            );
            break;
          }
          case "beforeTransition":
          case "afterTransition":
          case "aroundTransition":
            for (const arg of args) addRequirements(states, arg, CALLBACK_KEYS);
        }
      }

      const isSpread = ((options?.[UNKNOWN] ?? []) as Args[]).some((value) => value.length === 0);
      const named = (key: string): string | false | undefined => {
        const value = options?.[key];
        if (isSpread) return false;
        if (typeof value === "string") return value;
        return value == null || value === false ? undefined : false;
      };
      const [attribute, namespace, action] = ["attribute", "namespace", "action"].map(named);
      const integration = options?.integration;
      const isActiveRecord = integration === undefined || integration === "active-record";
      const isSaved = !isSpread && options?.action === undefined && isActiveRecord;
      return {
        states,
        events,
        integerStates,
        name: name === undefined || typeof name === "string" ? name : ANY,
        attribute: attribute || undefined,
        namespace: namespace || undefined,
        action: action || (isSaved ? "save" : undefined),
        plural: named("plural"),
        isActiveRecord: isRead && isActiveRecord,
        isUnread:
          (name !== undefined && typeof name !== "string") ||
          !isRead ||
          attribute === false ||
          namespace === false,
      };
    });
    const written = writtenMachines(klass);
    const unnamed = [...written.values()].filter(
      (line) => line.name !== ANY && !calls.some((call) => call.name === line.name),
    );
    return calls.map((call) => {
      if (!call.isUnread) return call;
      const line = call.name === ANY ? unnamed.shift() : written.get(call.name ?? "state");
      if (!line) return call;
      const { name, attribute, namespace, action, isUnread } = line;
      return {
        ...call,
        name: call.name === undefined ? undefined : name,
        attribute: attribute ?? call.attribute,
        namespace: namespace ?? call.namespace,
        action: action ?? call.action,
        isUnread,
      };
    });
  }

  const machines = new Map<string, MacroMachine>();
  const written = writtenMachines(model);
  const open = (call: Call, args?: Args): void => {
    const name = call.name ?? [...machines.keys()][0] ?? "state";
    const machine = machines.get(name);
    const own = (names: ReadonlySet<string>) => (args ? names : []);
    machines.set(name, {
      ...(machine ?? call),
      name,
      states: new Set([...(machine?.states ?? []), ...call.states]),
      integerStates: new Set([...(machine?.integerStates ?? []), ...call.integerStates]),
      ownStates: [...new Set([...(machine?.ownStates ?? []), ...own(call.states)])],
      ownEvents: [...new Set([...(machine?.ownEvents ?? []), ...own(call.events)])],
      isWritten: written.has(name) || written.has(ANY),
      calls: [...(machine?.calls ?? []), ...(args ? [args] : [])],
    });
  };
  for (const klass of model.superclasses) {
    const calls = readCalls(klass);
    for (const call of calls) open(call);
    for (const line of writtenMachines(klass).values())
      if (!calls.some((call) => call.name === line.name)) open(line);
  }
  for (const [index, call] of readCalls(model).entries()) open(call, model.calls[index]);
  return [...machines.values()];
}

/** @noRailsEquivalent PERMANENT */
export function literalUnion(names: Iterable<string>): string {
  return [...names].map((name) => JSON.stringify(name)).join(" | ") || "never";
}

/** @noRailsEquivalent PERMANENT */
export function parameterOf(type: string, method: string): string {
  return `(${type} extends { ${method}: (name: infer N, ...args: never[]) => unknown } ? N : never)`;
}

/** @noRailsEquivalent PERMANENT */
export function classMethodNames(
  { name, isWritten, ownStates, ownEvents }: MacroMachine,
  { className, superName }: MacroModel,
) {
  const capitalized = camelized(`_${name}`);
  const names = (instanceMethod: string, classMethod: string, own: readonly string[]): string =>
    `Extract<${[
      ...(isWritten ? [parameterOf(className, instanceMethod)] : []),
      ...(superName === undefined ? [] : [parameterOf(`typeof ${superName}`, classMethod)]),
      literalUnion(own),
    ].join(" | ")}, string>`;
  const humanState = `human${capitalized}Name`;
  const humanEvent = `human${capitalized}EventName`;
  return {
    humanState,
    humanEvent,
    state: names(`is${capitalized}`, humanState, ownStates),
    event: names(`fire${capitalized}Event`, humanEvent, ownEvents),
  };
}

/** @noRailsEquivalent PERMANENT */
export function openedMachine(args: Args, model: MacroModel): MacroMachine | undefined {
  const machine = machinesOf(model).find(({ calls }) => calls[0] === args);
  if (!machine || machine.name === ANY) return undefined;
  const { isWritten, ownStates, ownEvents } = machine;
  return isWritten || ownStates.length + ownEvents.length > 0 ? machine : undefined;
}
