import { Base as ActiveRecordBase, RecordInvalid, Rollback } from "@blazetrails/activerecord";
import type { ValueType } from "@blazetrails/activemodel";
import { EnumMethods } from "@blazetrails/activerecord/enum.js";
import { isSchemaLoaded } from "@blazetrails/activerecord/model-schema.js";
import { ActiveSupport, assertValidKeys, isPresent } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { partition } from "@blazetrails/ruby-compat/enumerable";
import { File } from "@blazetrails/ruby-compat/file";
import { except, fetch, hashAref, keys, slice } from "@blazetrails/ruby-compat/hash";
import {
  classModule,
  constSet,
  extend,
  include,
  isModuleIncluded,
  rbCallSuper,
  rbModAncestors,
} from "@blazetrails/ruby-compat/include";
import { kernelCatch, throwDataP } from "@blazetrails/ruby-compat/kernel-catch";
import { rbIntegerTypeP } from "@blazetrails/ruby-compat/numeric";
import {
  camelized,
  isPlainHash,
  rbInspect,
  rbModDefineMethod,
  rbModName,
  rbObjAsString,
  rbObjRespondTo,
  rbSingletonClass,
} from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Callback } from "@blazetrails/state-machines/callback";
import type { Callable } from "@blazetrails/state-machines/eval-helpers";
import { Event } from "@blazetrails/state-machines/event";
import { isMethodDefined, moduleTable } from "@blazetrails/state-machines/helper-module";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { Base } from "@blazetrails/state-machines/integrations/base";
import type { Machine } from "@blazetrails/state-machines/machine";
import type { MachineOptions } from "@blazetrails/state-machines/machine/configuration";
import type {
  CallbackArgument,
  CallbackOptions,
} from "@blazetrails/state-machines/machine/parsing";
import type { Scope } from "@blazetrails/state-machines/machine/scoping";
import type { StateArgument } from "@blazetrails/state-machines/machine/state-methods";
import type { HelperScope } from "@blazetrails/state-machines/helper-module";
import type { MachineClass } from "@blazetrails/state-machines/namespaces";
import type { State } from "@blazetrails/state-machines/state";
import { capitalized, symInspect } from "@blazetrails/state-machines/sym-inspect";
import type { Transition } from "@blazetrails/state-machines/transition";
import { ActiveModel } from "@blazetrails/state-machines-activemodel";
import { ForceState } from "./active-record/force-state.js";
import { StateGuard } from "./active-record/state-guard.js";
import { Integer } from "./active-record/type/integer.js";
import { VERSION } from "./active-record/version.js";

type Record_ = ActiveRecordBase;

type RecordClass = MachineClass & typeof ActiveRecordBase;

/** @noRailsEquivalent PERMANENT */
export interface EnumOptions {
  prefix?: boolean | string | null;
  suffix?: boolean | string | null;
  scopes?: boolean;
}

/** @noRailsEquivalent PERMANENT */
export interface EnumIntegration extends EnumOptions {
  enabled: boolean;
  enumValues: ReadonlyMap<string, unknown>;
  originalEnumMethods: string[];
  stateMachineMethods: string[];
}

type EnumMethodType = "predicate" | "bang" | "scope";

type MachineSelf = Machine & MachineMethods;

/** @noRailsEquivalent CONVERGEABLE machine-predicate-reaches-the-generated-attribute-predicate */
function includeAttributeQuery(klass: RecordClass, attribute: string): void {
  const query = `is${capitalized(camelized(attribute))}`;
  if (isMethodDefined(klass.prototype, query)) return;

  const table = moduleTable(() => `${rbModName(klass)} ${attribute} query`);
  include(klass, table);
  rbModDefineMethod(table, query, function (this: Record_) {
    return this.queryAttribute(attribute);
  });
}

export const RefusalReset = {
  async reload(this: object, ...args: unknown[]): Promise<unknown> {
    const result = await rbCallSuper(this, RefusalReset.reload, ...args);
    Event.clearRefusals(this);
    return result;
  },
};

/** @noRailsEquivalent PERMANENT */
export const SchemaDefaults = {
  /** @noRailsEquivalent PERMANENT */
  loadSchemaBang(this: RecordClass): void {
    rbCallSuper(this, SchemaDefaults.loadSchemaBang);
    if (!isSchemaLoaded.call(this)) return;

    for (const machine of this.stateMachines.values() as Iterable<MachineSelf>) {
      if (!machine.isIntegerColumn()) machine._integerTypeRegistered = false;
      machine.recheckConflictingAttributeDefault();
    }
  },
};

/** @noRailsEquivalent PERMANENT */
export const StateInitializer = {
  /** @noRailsEquivalent PERMANENT */
  initWithAttributes(
    this: Record_,
    attributes: unknown,
    newRecord = false,
    block: ((record: Record_) => void) | null = null,
  ): unknown {
    return rbCallSuper(
      this,
      StateInitializer.initWithAttributes,
      attributes,
      newRecord,
      (record: Record_) => {
        ActiveRecord.initializeTransientStates(record);
        block?.(record);
      },
    );
  },
};

const ENUM_DEFAULTS = Object.freeze({ prefix: true, suffix: false, scopes: true });

const ENUM_METHODS = Object.freeze({
  predicate: [(name: string) => `is${capitalized(name)}`, "defineStatePredicateMethod"],
  bang: [(name: string) => `${name}Bang`, "defineStateBangMethod"],
  scope: [(name: string) => name, "defineStateScopeMethod"],
} as const);

export interface MachineMethods {
  /** @internal */
  _enumIntegration?: EnumIntegration;
  /** @internal */
  _directAssignment?: "allow" | "deny";
  /** @internal */
  _explicitInitialState?: boolean;
  /** @internal */
  _attributeDefaultConflictWarned?: boolean;
  /** @internal */
  _integerTypeRegistered?: boolean;
  /** @internal */
  _processedStates?: Set<string>;
}

export class MachineMethods {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  afterInitialize(this: MachineSelf): void {
    rbCallSuper(this, MachineMethods.prototype.afterInitialize);
    this.initializeEnumIntegration();

    if (this.isRegisterIntegerType()) this.registerIntegerType();
  }

  get enumIntegration(): EnumIntegration | null {
    return this._enumIntegration ?? null;
  }

  set enumIntegration(config: EnumIntegration) {
    this._enumIntegration = config;
  }

  get ownerClass(): RecordClass {
    return rbCallSuper(this, ownerClassAccessor.get!) as RecordClass;
  }

  set ownerClass(klass: RecordClass) {
    const machine = this as unknown as MachineSelf;
    includeAttributeQuery(klass, machine.attribute());
    rbCallSuper(this, ownerClassAccessor.set!, klass);
    if (!isModuleIncluded(klass, RefusalReset)) include(klass, RefusalReset);
    if (!isModuleIncluded(klass, ForceState)) include(klass, ForceState);
    if (!isModuleIncluded(rbSingletonClass(klass), SchemaDefaults)) extend(klass, SchemaDefaults);
    if (machine.isDirectAssignmentDenied()) StateGuard.install(klass, machine.attribute());
    if (machine.isIntegerTypeRegistered()) machine.registerIntegerType();
  }

  directAssignment(this: MachineSelf): "allow" | "deny" {
    return (this._directAssignment ??= (() => {
      const { integrationOptions } = this;
      const mode = Object.hasOwn(integrationOptions, "directAssignment")
        ? integrationOptions.directAssignment
        : ActiveRecord.directAssignment;
      if (!(ActiveRecord.DIRECT_ASSIGNMENT_MODES as readonly unknown[]).includes(mode)) {
        throw new ArgumentError(
          `Invalid direct_assignment: ${symInspect(mode)} (expected one of ${symInspect(ActiveRecord.DIRECT_ASSIGNMENT_MODES)})`,
        );
      }

      return mode as "allow" | "deny";
    })());
  }

  isDirectAssignmentDenied(this: MachineSelf): boolean {
    return this.directAssignment() === "deny";
  }

  detectEnumIntegration(this: MachineSelf): EnumIntegration | null {
    const options = this.enumOptions();
    const values = this.trailsEnum();
    if (values === null) return null;

    return {
      ...ENUM_DEFAULTS,
      ...options,
      enabled: true,
      enumValues: values,
      originalEnumMethods: this.detectExistingEnumMethods(),
      stateMachineMethods: [],
    };
  }

  trailsEnum(this: MachineSelf): ReadonlyMap<string, unknown> | null {
    const { definedEnums } = this.ownerClass;
    const attribute = this.attribute();
    return Object.hasOwn(definedEnums, attribute) ? definedEnums[attribute] : null;
  }

  enumOptions(this: MachineSelf): EnumOptions {
    if (!Object.hasOwn(this.integrationOptions, "enum")) return {};

    const options = this.integrationOptions.enum;
    if (!isPlainHash(options)) {
      throw new ArgumentError(
        `Invalid enum: ${rbInspect(options)} (expected a Hash of :prefix, :suffix and :scopes)`,
      );
    }

    assertValidKeys(options, ...Object.keys(ENUM_DEFAULTS));
    if (this.trailsEnum() !== null) return options;

    throw new ArgumentError(
      `The enum option needs a Rails enum on ${symInspect(this.attribute())}, declared before the machine`,
    );
  }

  initializeEnumIntegration(this: MachineSelf): void {
    const config = this.detectEnumIntegration();
    if (config === null) return;

    this.enumIntegration = config;
  }

  state(this: MachineSelf, ...args: StateArgument[]): State | State[] {
    const result = rbCallSuper(this, MachineMethods.prototype.state, ...args) as State | State[];

    if (this.isEnumIntegrated()) this.generateStateMachineMethods();

    if (this.isIntegerTypeRegistered()) this.recheckConflictingAttributeDefault();

    return result;
  }

  setInitialState(this: MachineSelf, newInitialState: MachineOptions["initial"]): void {
    this._explicitInitialState = newInitialState != null;
    rbCallSuper(this, MachineMethods.prototype.setInitialState, newInitialState);
  }

  initialState(this: MachineSelf, object: object): State | null {
    const superState = (): State | null =>
      rbCallSuper(this, MachineMethods.prototype.initialState, object) as State | null;
    if (this.isExplicitInitialState()) return superState();

    return this.schemaDefaultState() ?? superState();
  }

  isTransientAttribute(
    this: MachineSelf,
    klass: RecordClass = this.ownerClass as RecordClass,
  ): boolean {
    if (klass.isAbstractClass() || Object.keys(klass.columnsHash()).length === 0) return false;
    return !Object.hasOwn(
      klass.columnsHash(),
      fetch(klass.attributeAliases, this.attribute(), this.attribute()),
    );
  }

  isExplicitInitialState(this: MachineSelf): boolean {
    return this._explicitInitialState === true;
  }

  checkConflictingAttributeDefault(this: MachineSelf): void {
    if (this._attributeDefaultConflictWarned || this.isSchemaDefaultInitialState()) return;

    const initialState = this.states.toA().find((state) => state.initial) ?? null;
    const conflict =
      this.ownerClassAttributeDefault() != null &&
      (this.isDynamicInitialState() || !this.ownerClassAttributeDefaultMatches(initialState!));
    if (!conflict) return;

    this._attributeDefaultConflictWarned = true;
    rbCallSuper(this, MachineMethods.prototype.checkConflictingAttributeDefault);
  }

  isRegisterIntegerType(this: MachineSelf): boolean {
    return (
      ActiveRecord.autoConvertIntegerStateAttributes &&
      this.isIntegerColumn() &&
      !this.isEnumIntegrated()
    );
  }

  isEnumIntegrated(this: MachineSelf): boolean {
    return this.enumIntegration != null && this.enumIntegration.enabled;
  }

  enumMapping(this: MachineSelf): ReadonlyMap<string, unknown> {
    if (!this.isEnumIntegrated()) return new Map();

    return this.enumIntegration!.enumValues;
  }

  originalEnumMethods(this: MachineSelf): string[] {
    if (!this.isEnumIntegrated()) return [];

    return this.enumIntegration!.originalEnumMethods;
  }

  stateMachineMethods(this: MachineSelf): string[] {
    if (!this.isEnumIntegrated()) return [];

    return this.enumIntegration!.stateMachineMethods;
  }

  isIntegerTypeRegistered(this: MachineSelf): boolean {
    return this._integerTypeRegistered === true;
  }

  afterTransition(this: MachineSelf, ...args: CallbackArgument[]): Callback {
    const given = [...args];
    const block = typeof args.at(-1) === "function" ? (args.pop() as Callable) : null;
    const lastOptions = isPlainHash(args.at(-1)) ? (args.pop() as CallbackOptions) : {};
    const parsed = this.parseCallbackArguments(args, lastOptions) as CallbackOptions;
    const flag = hashAref(parsed, "afterCommit");
    const superCallback = (...callbackArgs: CallbackArgument[]): Callback =>
      rbCallSuper(this, MachineMethods.prototype.afterTransition, ...callbackArgs) as Callback;
    if (flag !== true && flag !== false) return superCallback(...given);

    const options = except(parsed, "afterCommit") as CallbackOptions;
    if (!flag) return superCallback(options, ...(block === null ? [] : [block]));

    const methodOptions = {
      ...(parsed instanceof Map
        ? Object.fromEntries(slice(parsed as Map<string, unknown>, "do", "bindToObject"))
        : slice(parsed, "do", "bindToObject")),
      terminator: this.callbackTerminator(),
    };
    const branchOptions = except(options, "do", "bindToObject", "terminator") as CallbackOptions;

    const deferred = new Callback("after", methodOptions, ...(block === null ? [] : [block]));

    return superCallback(
      branchOptions,
      { bindToObject: false },
      async (object: object, transition: Transition) => {
        await (object.constructor as RecordClass).currentTransaction().afterCommit(async () => {
          try {
            await kernelCatch(":halt", () => deferred.call(object, {}, [transition]));
          } catch (e) {
            if (throwDataP(e) || (e instanceof Exception && !(e instanceof StandardError))) throw e;
            await ActiveSupport.errorReporter.report(e as Error, {
              handled: false,
              source: "state_machines-activerecord",
            });
          }
        });
      },
    );
  }

  write(
    this: MachineSelf,
    object: Record_,
    attrSym: string,
    value: unknown,
    ivar = false,
  ): unknown {
    const write = (): unknown =>
      rbCallSuper(this, MachineMethods.prototype.write, object, attrSym, value, ivar);
    if (attrSym !== "state" || ivar) return write();

    return StateGuard.authorize(object, StateGuard.guardedName(this), write);
  }

  async aroundValidation(
    this: MachineSelf,
    object: Record_,
    block: () => unknown,
  ): Promise<unknown> {
    StateGuard.verifyBeforeTransitionsBang(object);
    return rbCallSuper(this, MachineMethods.prototype.aroundValidation, object, block);
  }

  read(this: MachineSelf, object: Record_, attrSym: string, ivar = false): unknown {
    const read = (): unknown =>
      rbCallSuper(this, MachineMethods.prototype.read, object, attrSym, ivar);
    if (!(this.isIntegerTypeRegistered() && attrSym === "state")) return read();
    if (!this.isMixedIntegerStateValues()) return read();

    const raw = object.readAttributeBeforeTypeCast(this.attribute()) ?? null;
    const states = this.states.toA();
    if (typeof raw === "string") {
      const matched = states.find((s) => s.name !== null && s.name === raw);
      if (matched) return matched.value();
    }

    const name = this.ownerClass.typeForAttribute(this.attribute()).deserialize(raw);
    const matched = states.find((s) => s.name !== null && s.name === rbObjAsString(name));
    return matched ? matched.value() : raw;
  }

  /** @internal */
  isIgnoreMethodConflict(this: MachineSelf, method: string): boolean {
    return (
      this.isEnumPredicate(method) ||
      (rbCallSuper(this, MachineMethods.prototype.isIgnoreMethodConflict, method) as boolean)
    );
  }

  /** @internal */
  isEnumPredicate(this: MachineSelf, method: string): boolean {
    return this.isEnumIntegrated() && this.isDefinedByEnum(method) && this.isReadsOwnEnum(method);
  }

  /** @internal */
  isDefinedByEnum(this: MachineSelf, method: string): boolean {
    if (!isMethodDefined(this.ownerClass.prototype, method)) return false;

    const defined = (this.ownerClass.prototype as unknown as Record<string, unknown>)[method];
    return rbModAncestors(this.ownerClass).some(
      (mod) =>
        mod instanceof EnumMethods &&
        Object.hasOwn(mod, method) &&
        (mod as unknown as Record<string, unknown>)[method] === defined,
    );
  }

  /** @internal */
  isReadsOwnEnum(this: MachineSelf, method: string): boolean {
    let read: string | null = null;
    const { definedEnums, prototype } = this.ownerClass;
    const probe = Object.defineProperties(
      {},
      Object.fromEntries(
        Object.keys(definedEnums).map((name) => [
          `${name}ForDatabase`,
          {
            get() {
              read = name;
              return null;
            },
          },
        ]),
      ),
    );
    Object.assign(probe, {
      _attributes: this.enumReadRecorder((name) => {
        read = name;
      }),
    });
    try {
      (prototype as unknown as Record<string, (this: object) => unknown>)[method].call(probe);
    } catch (e) {
      if (!(e instanceof StandardError)) throw e;
    }
    return read === this.attribute();
  }

  /**
   * @internal
   * @missingRailsCall new — PERMANENT
   */
  enumReadRecorder(onRead: (name: string) => void): object {
    const attribute: object = { type: () => attribute, valueForEnumPredicate: () => null };
    return {
      getAttribute(name: string) {
        onRead(name);
        return attribute;
      },
    };
  }

  /** @internal */
  isSchemaDefaultInitialState(this: MachineSelf): boolean {
    return !this.isExplicitInitialState() && this.schemaDefaultState() !== null;
  }

  /** @internal */
  schemaDefaultState(this: MachineSelf): State | null {
    if (this.ownerClassAttributeDefault() == null) return null;

    return (
      this.states
        .toA()
        .find((state) => state.name !== null && this.ownerClassAttributeDefaultMatches(state)) ??
      null
    );
  }

  /** @internal */
  recheckConflictingAttributeDefault(this: MachineSelf): void {
    if (!this.states.toA().some((state) => state.initial)) return;

    this.checkConflictingAttributeDefault();
  }

  /** @internal */
  isMixedIntegerStateValues(this: MachineSelf): boolean {
    const named = this.states.toA().filter((s) => s.name !== null);
    const explicit = named.filter((s) => rbIntegerTypeP(s.value(false))).length;
    return explicit > 0 && explicit < named.length;
  }

  /** @internal */
  isIntegerColumn(this: MachineSelf): boolean {
    const klass = this.ownerClass;
    if (!rbObjRespondTo(klass, "typeForAttribute")) return false;
    if (klass.isAbstractClass()) return false;
    if (Object.keys(klass.columnsHash()).length === 0) return true;

    return klass.typeForAttribute(this.attribute()).type() === "integer";
  }

  /** @internal */
  registerIntegerType(this: MachineSelf): void {
    this._integerTypeRegistered = true;

    const { states } = this;
    this.ownerClass.decorateAttributes(
      [this.attribute()],
      (_name: string, currentType: ValueType | null) => {
        if (currentType?.type() !== "integer") return null;
        const rawType = currentType instanceof Integer ? currentType.rawType : currentType;
        return new Integer(states, { rawType });
      },
    );
  }

  /** @internal */
  detectExistingEnumMethods(this: MachineSelf): string[] {
    const enumValues = this.trailsEnum();
    if (enumValues === null) return [];

    const methods: string[] = [];
    const klass = this.ownerClass;

    for (const key of enumValues.keys()) {
      const value = camelized(key);
      const predicate = ENUM_METHODS.predicate[0](value);
      if (isMethodDefined(klass.prototype, predicate)) methods.push(predicate);

      const bangMethod = ENUM_METHODS.bang[0](value);
      if (isMethodDefined(klass.prototype, bangMethod)) methods.push(bangMethod);

      if (rbObjRespondTo(klass, value)) methods.push(value);
      const negated = `not${capitalized(value)}`;
      if (rbObjRespondTo(klass, negated)) methods.push(negated);
    }

    return methods;
  }

  /** @internal */
  generateStateMethodName(
    this: MachineSelf,
    stateName: string,
    methodType: EnumMethodType,
  ): string {
    if (!this.isEnumIntegrated()) return stateName;

    const prefix = this.enumAffix("prefix");
    const suffix = this.enumAffix("suffix");

    return ENUM_METHODS[methodType][0](
      camelized(
        `${prefix !== null ? `${prefix}_` : ""}${stateName}${suffix !== null ? `_${suffix}` : ""}`,
      ),
    );
  }

  /** @internal */
  enumAffix(this: MachineSelf, option: "prefix" | "suffix"): string | null {
    const value = this.enumIntegration![option];
    return value === true ? this.attribute() : value || value === "" ? value : null;
  }

  /** @internal */
  generateStateMachineMethods(this: MachineSelf): void {
    this._processedStates ??= new Set();
    const types = Object.entries(
      this.enumIntegration!.scopes ? ENUM_METHODS : except(ENUM_METHODS, "scope"),
    ) as [EnumMethodType, (typeof ENUM_METHODS)[EnumMethodType]][];

    this.states.each((state) => {
      if (state.name === null) return;

      const stateName = state.name;
      if (this._processedStates!.has(stateName)) return;
      this._processedStates!.add(stateName);

      for (const [type, [spelling, definer]] of types) {
        const methodName = this.generateStateMethodName(stateName, type);
        if (methodName === spelling(camelized(stateName))) continue;

        this[definer](stateName, methodName);
        this.trackGeneratedMethod(methodName);
      }
    });
  }

  /** @internal */
  defineStatePredicateMethod(this: MachineSelf, stateName: string, methodName: string): void {
    const machineAttribute = this.attribute();
    rbModDefineMethod(this.ownerClass, methodName, function (this: object) {
      const machine = (this.constructor as RecordClass).stateMachine(machineAttribute);
      return machine.states.matches(this, stateName);
    });
  }

  /** @internal */
  defineStateBangMethod(this: MachineSelf, stateName: string, methodName: string): void {
    rbModDefineMethod(this.ownerClass, methodName, function () {
      throw new RuntimeError(
        `${methodName} is a conflict-resolution placeholder. ` +
          `Use the original enum method '${stateName}!' or state machine events instead.`,
      );
    });
  }

  /** @internal */
  defineStateScopeMethod(this: MachineSelf, stateName: string, methodName: string): void {
    const machineAttribute = this.attribute();
    const scopeLambda = function (this: RecordClass, value = true): unknown {
      const machine = this.stateMachine(machineAttribute);
      const stateValue = machine.states.get(stateName)!.value();
      if (value) {
        return this.where({ [machineAttribute]: stateValue });
      } else {
        return this.where().not({ [machineAttribute]: stateValue });
      }
    };

    const negated = `not${capitalized(methodName)}`;
    extend(this.ownerClass, {
      [methodName]: scopeLambda,
      [negated](this: RecordClass): unknown {
        return (this as unknown as Record<string, (value: boolean) => unknown>)[methodName](false);
      },
    });
  }

  /** @internal */
  trackGeneratedMethod(this: MachineSelf, methodName: string): void {
    const tracked = this.enumIntegration!.stateMachineMethods;
    if (!tracked.includes(methodName)) tracked.push(methodName);
  }
}

const ownerClassAccessor = Object.getOwnPropertyDescriptor(MachineMethods.prototype, "ownerClass")!;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ActiveRecord extends MachineMethods {}

export class ActiveRecord {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  /** @noRailsEquivalent PERMANENT */
  static readonly VERSION = VERSION;

  static readonly StateGuard: typeof StateGuard = StateGuard;
  static readonly ForceState = ForceState;
  static readonly RefusalReset = RefusalReset;
  static readonly MachineMethods = MachineMethods;

  /** @noRailsEquivalent PERMANENT */
  static readonly StateInitializer = StateInitializer;
  /** @noRailsEquivalent PERMANENT */
  static readonly SchemaDefaults = SchemaDefaults;

  static readonly DIRECT_ASSIGNMENT_MODES = Object.freeze(["allow", "deny"] as const);
  static readonly ENUM_DEFAULTS = ENUM_DEFAULTS;
  static readonly ENUM_METHODS = ENUM_METHODS;

  /** @internal */
  static readonly _defaults: Record<string, unknown> = { action: "save", useTransactions: true };
  static autoConvertIntegerStateAttributes = true;
  static directAssignment: "allow" | "deny" = "allow";

  static integrationOptions(): readonly string[] {
    return ["directAssignment", "enum"];
  }

  static matchingAncestors(): readonly object[] {
    return [ActiveRecordBase];
  }

  /** @missingRailsName class — PERMANENT */
  static initializeTransientStates(record: Record_): void {
    const machines = [...(record.constructor as RecordClass).stateMachines.values()].filter(
      (machine) => (machine as MachineSelf).isTransientAttribute(record.constructor as RecordClass),
    );
    const [static_, dynamic] = partition(machines, (machine) => !machine.isDynamicInitialState());
    for (const machine of [...static_, ...dynamic]) machine.initializeState(record);
  }

  static initializeNewRecordStates(
    record: Record_,
    attributes: Record<string, unknown> | Map<string, unknown>,
  ): void {
    const machines = (record.constructor as RecordClass).stateMachines;
    machines.initializeStates(record, { dynamic: false }, attributes);

    const given = keys(attributes);
    for (const machine of machines.values()) {
      if (!machine.isDynamicInitialState()) continue;

      machine.initializeState(record, { force: !given.includes(StateGuard.guardedName(machine)) });
    }
  }

  /** @internal */
  protected localePath(): string {
    return `${File.dirname(decodeURIComponent(new URL(import.meta.url).pathname))}/active-record/locale.js`;
  }

  /** @internal */
  isRunsValidationsOnAction(): boolean {
    return (this as unknown as Machine).action === "save";
  }

  /** @internal */
  ownerClassAttributeDefault(this: MachineSelf): unknown {
    const klass = this.ownerClass;
    if (klass.isAbstractClass() || Object.keys(klass.columnsHash()).length === 0) return null;

    const name = fetch(klass.attributeAliases, this.attribute(), this.attribute());
    const type = klass.typeForAttribute(name);
    if (type instanceof Integer) {
      return klass._defaultAttributes().getAttribute(name).withType(type.rawType).value();
    }
    return klass.columnDefaults[name] ?? null;
  }

  /** @internal */
  ownerClassAttributeDefaultMatches(this: MachineSelf, state: State): boolean {
    const matches = rbCallSuper(
      this,
      ActiveRecord.prototype.ownerClassAttributeDefaultMatches,
      state,
    ) as boolean;
    if (matches || !this.isIntegerTypeRegistered()) return matches;

    const default_ = this.ownerClassAttributeDefault();
    return state.matches(this.ownerClass.typeForAttribute(this.attribute()).deserialize(default_));
  }

  /** @internal */
  defineStateInitializer(this: MachineSelf): void {
    include(this.ownerClass, StateInitializer);
  }

  /** @internal */
  defineActionHook(this: MachineSelf): void {
    if (this.actionHook() === "save") {
      const { name } = this;
      const machineFor = (object: object): Machine & ActiveRecord =>
        (object.constructor as RecordClass).stateMachine(name) as Machine & ActiveRecord;

      const save = async function (this: Record_, ...args: unknown[]): Promise<unknown> {
        return machineFor(this).aroundSave(this, () => rbCallSuper(this, save, ...args));
      };
      const saveBang = async function (this: Record_, ...args: unknown[]): Promise<unknown> {
        const result = await machineFor(this).aroundSave(this, () =>
          rbCallSuper(this, saveBang, ...args),
        );
        if (result == null || result === false) throw new RecordInvalid(this);
        return result;
      };
      const changedForAutosave = function (this: Record_): unknown {
        return (
          rbCallSuper(this, changedForAutosave) ||
          [...(this.constructor as RecordClass).stateMachines.values()].some(
            (machine) => machine.action === "save" && machine.read(this, "event") !== null,
          )
        );
      };
      const { instance } = this._helperModules;
      instance.defineMethod("save", save);
      instance.defineMethod("saveBang", saveBang);
      instance.defineMethod("changedForAutosave", changedForAutosave);
    } else {
      rbCallSuper(this, ActiveRecord.prototype.defineActionHook);
    }
  }

  /** @internal */
  async aroundSave(this: MachineSelf, object: Record_, block: () => unknown): Promise<unknown> {
    StateGuard.verifyBeforeTransitionsBang(object);
    const transitions = await (object.constructor as RecordClass).stateMachines.transitions(
      object,
      this.action!,
    );
    return transitions.perform(block);
  }

  /** @internal */
  createWithScope(this: MachineSelf, _name: string): Scope {
    const attrName = this.attribute();
    return (klass, values) => {
      if (isPresent(values)) {
        return (klass as RecordClass).where({ [attrName]: values });
      } else {
        return (klass as RecordClass).all();
      }
    };
  }

  /** @internal */
  createWithoutScope(this: MachineSelf, _name: string): Scope {
    const attrName = this.attribute();
    return (klass, values) => {
      if (isPresent(values)) {
        return (klass as RecordClass).where().not({ [attrName]: values });
      } else {
        return (klass as RecordClass).all();
      }
    };
  }

  /** @internal */
  async transaction(object: object, block: () => unknown): Promise<unknown> {
    let result: unknown = null;
    await (object.constructor as RecordClass).transaction(async () => {
      result = await block();
      if (result == null || result === false) throw new Rollback();
    });
    return result;
  }

  /** @internal */
  ownerClassAncestorHasMethod(
    this: MachineSelf,
    scope: HelperScope,
    method: string,
  ): object | null {
    return scope === "instance" && method === `is${capitalized(camelized(this.attribute()))}`
      ? this.ownerClass
      : (rbCallSuper(this, ActiveRecord.prototype.ownerClassAncestorHasMethod, scope, method) as
          object | null);
  }
}
include(ActiveRecord, Base);
include(ActiveRecord, ActiveModel);
include(ActiveRecord, MachineMethods);
constSet(Integrations, "ActiveRecord", ActiveRecord);
Integrations.register(ActiveRecord);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => ActiveRecord, null, "StateMachines::Integrations::ActiveRecord"],
  [() => MachineMethods, null, "StateMachines::Integrations::ActiveRecord::MachineMethods"],
  [() => RefusalReset, null, "StateMachines::Integrations::ActiveRecord::RefusalReset"],
]);
