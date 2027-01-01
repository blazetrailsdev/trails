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

interface Names {
  readonly states: Set<string>;
  readonly events: Set<string>;
  readonly integerStates: Set<string>;
}

interface Call extends Names {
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
  readonly openedBy?: Args;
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
export function readCall(call: Args): Call {
  const isBlock = (arg: unknown): arg is Block => typeof arg === "function";

  const isOptions = (arg: unknown): arg is Options =>
    typeof arg === "object" &&
    arg !== null &&
    !Array.isArray(arg) &&
    !(METHOD_CALL in arg) &&
    !(CONSTANT in arg);

  const argsOf = (arg: unknown, callee: string): Args => {
    if (typeof arg !== "object" || arg === null || !(METHOD_CALL in arg)) return [];
    const { name, args } = arg[METHOD_CALL] as { name: string; args: Args };
    return name === callee ? args : [];
  };

  const option = (arg: unknown, key: string): unknown => (isOptions(arg) ? arg[key] : undefined);

  function addNames(out: Set<string>, arg: unknown): void {
    if (typeof arg === "string") out.add(arg);
    else if (Array.isArray(arg)) for (const each of arg) addNames(out, each);
    else for (const excluded of argsOf(arg, "except").slice(0, 1)) addNames(out, excluded);
  }

  function addRequirements(out: Set<string>, arg: unknown, reserved: readonly string[]): void {
    addNames(out, argsOf(arg, "Map")[0]);
    if (!isOptions(arg)) return;
    const isExplicit = STATE_KEYS.some((key) => key in arg);
    for (const [key, value] of Object.entries(arg)) {
      if (isExplicit ? !STATE_KEYS.includes(key) : reserved.includes(key)) continue;
      if (!isExplicit) out.add(key);
      addNames(out, value);
    }
    if (!isExplicit) addNames(out, arg[UNKNOWN]);
  }

  function readBlock(block: Block, { states, events, integerStates }: Names): void {
    for (const { name, args } of block()) {
      const last = args.at(-1);
      const transitions = (isBlock(last) ? last() : []).filter(
        (call) => call.name === "transition",
      );
      switch (name) {
        case "state":
        case "otherStates":
          addNames(states, args);
          if (args.some((arg) => Number.isInteger(option(arg, "value"))))
            addNames(integerStates, args);
          for (const arg of transitions.flatMap((call) => call.args)) {
            for (const key of STATE_KEYS) addNames(states, option(arg, key));
            addNames(events, option(arg, "on"));
          }
          break;
        case "event":
        case "on":
          addNames(events, args);
          for (const call of transitions) addRequirements(states, call.args[0], CONDITION_KEYS);
          break;
        case "transition": {
          const on = option(args[1], "on");
          addNames(events, on ?? option(args[0], "on"));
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
  }

  const args = [...call];
  const isNamed = args.length > 0 && !isOptions(args[0]) && !isBlock(args[0]);
  const name = isNamed ? args.shift() : undefined;
  const options = isOptions(args[0]) ? (args.shift() as Options) : undefined;
  const isRead = options !== undefined || args.length === 0 || isBlock(args[0]);
  const block = args.find(isBlock);

  const isSpread = ((options?.[UNKNOWN] ?? []) as Args[]).some((value) => value.length === 0);
  const named = (key: string): string | false | undefined => {
    const value = options?.[key];
    if (isSpread) return false;
    return typeof value === "string" ? value : value == null || value === false ? undefined : false;
  };
  const { integration, action } = options ?? {};
  const isActiveRecord = integration === undefined || integration === "active-record";
  const names = {
    states: new Set<string>(),
    events: new Set<string>(),
    integerStates: new Set<string>(),
  };
  if (block || args.length === 0) addNames(names.states, options?.initial);
  if (block) readBlock(block, names);
  return {
    ...names,
    name: typeof name === "string" ? name : name === undefined ? undefined : ANY,
    attribute: named("attribute") || undefined,
    namespace: named("namespace") || undefined,
    action:
      named("action") || (!isSpread && action === undefined && isActiveRecord ? "save" : undefined),
    plural: named("plural"),
    isActiveRecord: isRead && isActiveRecord,
    isUnread:
      (name !== undefined && typeof name !== "string") ||
      !isRead ||
      named("attribute") === false ||
      named("namespace") === false,
  };
}

/** @noRailsEquivalent PERMANENT */
export function machinesOf(model: MacroModel): MacroMachine[] {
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
        const names = {
          states: new Set<string>(),
          events: new Set<string>(),
          integerStates: new Set<string>(),
        };
        return [
          name,
          { ...names, name, attribute, namespace, action, isActiveRecord: false, isUnread },
        ];
      }),
    );
  }

  function readCalls(klass: MacroClass): Call[] {
    const calls = klass.partialCalls.map(readCall);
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
        name,
        attribute: attribute ?? call.attribute,
        namespace: namespace ?? call.namespace,
        action: action ?? call.action,
        isUnread,
      };
    });
  }

  const machines = new Map<string, MacroMachine>();
  const written = writtenMachines(model);
  const open = (call: Call, openedBy?: Args): void => {
    const name = call.name ?? [...machines.keys()][0] ?? "state";
    const machine = machines.get(name);
    const own = (names: ReadonlySet<string>) => (openedBy ? names : []);
    machines.set(name, {
      ...(machine ?? call),
      name,
      states: new Set([...(machine?.states ?? []), ...call.states]),
      integerStates: new Set([...(machine?.integerStates ?? []), ...call.integerStates]),
      ownStates: [...new Set([...(machine?.ownStates ?? []), ...own(call.states)])],
      ownEvents: [...new Set([...(machine?.ownEvents ?? []), ...own(call.events)])],
      isWritten: written.has(name) || written.has(ANY),
      openedBy: machine?.openedBy ?? openedBy,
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
  const machine = machinesOf(model).find(({ openedBy }) => openedBy === args);
  if (!machine || machine.name === ANY) return undefined;
  const { isWritten, ownStates, ownEvents } = machine;
  return isWritten || ownStates.length + ownEvents.length > 0 ? machine : undefined;
}
