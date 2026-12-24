import "./constants.trailtie.generated.js";
import {
  DescendantsTracker,
  _deleteSubclass,
  moduleParents,
  underscore,
} from "@blazetrails/activesupport";
import { DSL } from "@blazetrails/rake";
import { extend, include, inherited, type Included } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbFSend, rbModName, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";
import { Initializable, type Collection, type InitializableClass } from "./initializable.js";
import { Configuration } from "./trailtie/configuration.js";
import { ownState, readOwnState, writeOwnState } from "./trailtie/per-class-state.js";

const ABSTRACT_RAILTIES = ["Trails::Railtie", "Trails::Engine", "Trails::Application"];

let loadCounter = 0;

/** @internal */
export function generateRailtieName(string: string): string {
  return underscore(string).replace(/\//g, "_");
}

export type BlockRunnerKind = "rakeTasks" | "console" | "runner" | "generators" | "server";
export type TrailtieBlock = (this: Trailtie, app: unknown) => unknown;

export interface Trailtie extends Included<typeof Initializable> {
  get initializers(): Collection;
}

export class Trailtie {
  declare static readonly initializers: Collection;
  declare static initializersChain: InitializableClass["initializersChain"];
  declare static initializersFor: InitializableClass["initializersFor"];
  declare static initializer: InitializableClass["initializer"];

  protected _config?: Configuration;
  private _railtieNamespace?: { readonly name: string } | null;

  constructor() {
    const klass = this.constructor as typeof Trailtie;
    if (klass.isAbstractRailtie()) {
      throw new RuntimeError(`${klass.name} is abstract, you cannot instantiate it directly.`);
    }
  }

  static subclasses(): Array<typeof Trailtie> {
    return (DescendantsTracker.subclasses(this) as Array<typeof Trailtie>)
      .filter((s) => !s.isAbstractRailtie())
      .sort((a, b) => (a.loadIndex() ?? 0) - (b.loadIndex() ?? 0));
  }

  static register(subclass: typeof Trailtie): void {
    const superclass = Object.getPrototypeOf(subclass) as typeof Trailtie;
    if (DescendantsTracker.subclasses(superclass).includes(subclass)) return;
    const chain: Array<typeof Trailtie> = [];
    for (let klass = subclass; klass !== Trailtie; klass = Object.getPrototypeOf(klass)) {
      chain.unshift(klass);
    }
    for (const klass of chain) {
      DescendantsTracker.registerSubclass(Object.getPrototypeOf(klass), klass);
    }
  }

  static isAbstractRailtie(): boolean {
    return ABSTRACT_RAILTIES.includes(this.name);
  }

  static railtieName(name?: string): string {
    if (name !== undefined) writeOwnState(this, "_railtieName", name);
    let existing = readOwnState<string>(this, "_railtieName");
    if (!existing) {
      existing = generateRailtieName(rbModName(this) ?? this.name);
      writeOwnState(this, "_railtieName", existing);
    }
    return existing;
  }

  static instance<T extends typeof Trailtie>(this: T): InstanceType<T> {
    return ownState(this, "_instance", () => new (this as unknown as new () => InstanceType<T>)());
  }

  static get config(): Configuration {
    return this.instance().config;
  }

  static configure<T>(block: (this: Trailtie) => T): T {
    return this.instance().configure(block);
  }

  static [inherited](subclass: typeof Trailtie): void {
    subclass.incrementLoadIndex();
  }

  /** @internal */
  protected static loadIndex(): number | undefined {
    return readOwnState<number>(this, "_loadIndex");
  }

  /** @internal */
  protected static incrementLoadIndex(): void {
    writeOwnState(this, "_loadIndex", ++loadCounter);
  }

  static rakeTasks(block: TrailtieBlock): TrailtieBlock[] {
    return registerBlockFor(this, "rakeTasks", block);
  }
  static console(block: TrailtieBlock): TrailtieBlock[] {
    return registerBlockFor(this, "console", block);
  }
  static runner(block: TrailtieBlock): TrailtieBlock[] {
    return registerBlockFor(this, "runner", block);
  }
  static generators(block: TrailtieBlock): TrailtieBlock[] {
    return registerBlockFor(this, "generators", block);
  }
  static server(block: TrailtieBlock): TrailtieBlock[] {
    return registerBlockFor(this, "server", block);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  static registeredBlocksFor(kind: BlockRunnerKind): TrailtieBlock[] {
    return readOwnState<TrailtieBlock[]>(this, blockKey(kind)) ?? [];
  }

  static respondToMissing(name: string, _includePrivate: boolean = false): boolean {
    if (this.isAbstractRailtie()) return false;

    return rbObjRespondTo(this.instance(), name) || false;
  }

  static methodMissing(name: string, ...args: unknown[]): unknown {
    if (!this.isAbstractRailtie() && rbObjRespondTo(this.instance(), name)) {
      return rbFSend(this.instance(), name, ...args);
    } else {
      throw new NoMethodError(`undefined method '${name}' for class ${rbModName(this)}`, name);
    }
  }

  get config(): Configuration {
    if (!this._config) this._config = new Configuration();
    return this._config;
  }

  get railtieName(): string {
    return (this.constructor as typeof Trailtie).railtieName();
  }

  configure<T>(block: (this: this) => T): T {
    return block.call(this);
  }

  railtieNamespace(): { readonly name: string } | null {
    return (this._railtieNamespace ??=
      (moduleParents(this.constructor).find((n) => rbObjRespondTo(n, "railtieNamespace")) as
        { readonly name: string } | undefined) ?? null);
  }

  inspect(): string {
    return `#<${rbModName(this.constructor)}>`;
  }

  async runConsoleBlocks(app: unknown): Promise<void> {
    const blocks: TrailtieBlock[] = [];
    eachRegisteredBlock(this, "console", (b) => blocks.push(b));
    for (const b of blocks) await b.call(this, app);
  }
  runGeneratorsBlocks(app: unknown): void {
    eachRegisteredBlock(this, "generators", (b) => b.call(this, app));
  }
  runRunnerBlocks(app: unknown): void {
    eachRegisteredBlock(this, "runner", (b) => b.call(this, app));
  }
  async runTasksBlocks(app: unknown): Promise<void> {
    extend(this, DSL);
    const blocks: TrailtieBlock[] = [];
    eachRegisteredBlock(this, "rakeTasks", (b) => blocks.push(b));
    for (const b of blocks) await b.call(this, app);
  }
  async runServerBlocks(app: unknown): Promise<void> {
    const blocks: TrailtieBlock[] = [];
    eachRegisteredBlock(this, "server", (b) => blocks.push(b));
    for (const b of blocks) await b.call(this, app);
  }
}

include(Trailtie, Initializable);

function blockKey(kind: BlockRunnerKind): string {
  return `_blocks_${kind}`;
}

/** @internal */
function registerBlockFor(
  klass: typeof Trailtie,
  type: BlockRunnerKind,
  block: TrailtieBlock,
): TrailtieBlock[] {
  const blocks = ownState(klass, blockKey(type), () => [] as TrailtieBlock[]);
  if (block != null) blocks.push(block);
  return blocks;
}

/** @internal */
function eachRegisteredBlock(
  instance: Trailtie,
  kind: BlockRunnerKind,
  fn: (b: TrailtieBlock) => void,
): void {
  let klass: typeof Trailtie | null = instance.constructor as typeof Trailtie;
  while (klass && "registeredBlocksFor" in klass) {
    for (const block of klass.registeredBlocksFor(kind)) fn(block);
    klass = Object.getPrototypeOf(klass) as typeof Trailtie | null;
  }
}

/** @noRailsEquivalent PERMANENT */
export function resetTrailtieRegistry(): () => void {
  const registry = new Set<typeof Trailtie>([
    Trailtie,
    ...(DescendantsTracker.descendants(Trailtie) as Array<typeof Trailtie>),
  ]);
  const toPrepareBlocks = [...Configuration._toPrepareBlocks];
  const options = { ...Configuration._options };
  const eagerLoadNamespaces = [...Configuration._eagerLoadNamespaces];
  const appGenerators = Configuration._appGenerators;
  Configuration._appGenerators = appGenerators?.dup();

  return () => {
    for (const klass of DescendantsTracker.descendants(Trailtie) as Array<typeof Trailtie>) {
      if (!registry.has(klass)) _deleteSubclass(Object.getPrototypeOf(klass), klass);
    }
    Configuration._toPrepareBlocks.length = 0;
    Configuration._toPrepareBlocks.push(...toPrepareBlocks);
    Configuration._eagerLoadNamespaces.length = 0;
    Configuration._eagerLoadNamespaces.push(...eagerLoadNamespaces);
    Configuration._appGenerators = appGenerators;
    for (const key of Object.keys(Configuration._options)) delete Configuration._options[key];
    Object.assign(Configuration._options, options);
  };
}

Object.defineProperty(Trailtie, "name", { value: "Trails::Railtie" });

Object.setPrototypeOf(
  Trailtie,
  new Proxy(Object.getPrototypeOf(Trailtie) as object, {
    get(target, prop, receiver: typeof Trailtie) {
      const value = Reflect.get(target, prop, receiver);
      if (
        value !== undefined ||
        typeof prop === "symbol" ||
        PROTOCOL_PROBES.has(prop) ||
        Reflect.has(target, prop) ||
        !(receiver === Trailtie || Object.prototype.isPrototypeOf.call(Trailtie, receiver))
      ) {
        return value;
      }
      if (receiver.respondToMissing(prop)) {
        const instance = receiver.instance() as unknown as Record<string, unknown>;
        if (prop in instance && typeof instance[prop] !== "function") {
          return receiver.methodMissing(prop);
        }
        return (...args: unknown[]) => receiver.methodMissing(prop, ...args);
      }
      return value;
    },
    set(target, prop, value, receiver: typeof Trailtie) {
      if (
        typeof prop === "symbol" ||
        !Object.prototype.isPrototypeOf.call(Trailtie, receiver) ||
        !rbObjRespondTo(receiver.prototype, `${prop}=`) ||
        !receiver.respondToMissing(`${prop}=`)
      ) {
        return Reflect.set(target, prop, value, receiver);
      }
      receiver.methodMissing(`${prop}=`, value);
      return true;
    },
  }),
);
