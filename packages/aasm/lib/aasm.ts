import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Map } from "@blazetrails/ruby-compat/concurrent/map";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { File } from "@blazetrails/ruby-compat/file";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { hiddenIvarGet, hiddenIvarSet } from "@blazetrails/ruby-compat/ivar-table";
import {
  classModule,
  extend,
  included,
  inherited,
  rbCallSuper,
  rbModAncestors,
} from "@blazetrails/ruby-compat/include";
import { throwDataP } from "@blazetrails/ruby-compat/kernel-catch";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import {
  camelized,
  rbFSend,
  rbModToS,
  rbObjClass,
  rbObjRespondTo,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { blockArg } from "@blazetrails/ruby-compat/string/support";
import { Base } from "./base.js";
import type { Event } from "./core/event.js";
import type { State } from "./core/state.js";
import { Transition } from "./core/transition.js";
import { InvalidTransition, UnknownStateMachineError } from "./errors.js";
import { InstanceBase } from "./instance-base.js";
import type { AASMBlock, AASMClass, AASMOptions, AASMRecord } from "./namespaces.js";
import { Persistence } from "./persistence.js";
import { StateMachine } from "./state-machine.js";
import { StateMachineStore } from "./state-machine-store.js";

/** @noRailsEquivalent PERMANENT */
export interface FireEventOptions {
  persist: boolean;
}

interface EventHooks {
  aasmEventFired(event: string, oldState: string, newState: string | null): unknown;
  aasmEventFailed(event: string, oldState: string): unknown;
}

type AasmArgs =
  | [name: string, options: AASMOptions, block?: AASMBlock]
  | [name: string, block?: AASMBlock]
  | [options: AASMOptions, block?: AASMBlock]
  | [block?: AASMBlock];

export const ClassMethods = {
  /** @noRailsEquivalent PERMANENT */
  [inherited](this: AASMClass, base: object): void {
    if (StateMachineStore.stores.get(base) === undefined) StateMachineStore.register(base, this);

    rbCallSuper(this, ClassMethods[inherited], base);
  },

  aasm(this: AASMClass, ...argv: AasmArgs): Base {
    const [args, block] = blockArg(argv);
    let stateMachineName: string;
    let options: AASMOptions;
    if (typeof args[0] === "string") {
      stateMachineName = args[0];
      options = args[1] ?? {};
    } else {
      stateMachineName = "default";
      options = args[0] ?? {};
    }

    const store = StateMachineStore.fetch(this, true);
    store.register(stateMachineName, new StateMachine(stateMachineName));

    const aasmKlass = options.withKlass ?? Base;

    if (!rbModAncestors(aasmKlass).includes(Base)) {
      throw new ArgumentError(`The class ${rbModToS(aasmKlass)} must inherit from AASM::Base!`);
    }

    const machines = (hiddenIvarGet(this, "aasm") ?? hiddenIvarSet(this, "aasm", new Map())) as Map<
      string,
      Base
    >;
    let machine = machines.get(stateMachineName);
    if (machine !== undefined) {
      const { config } = machine.stateMachine;
      for (const [key, value] of Object.entries(options)) {
        if (!(key in config)) {
          throw new NoMethodError(
            `undefined method '${key}=' for an instance of AASM::Configuration`,
          );
        }
        (config as unknown as Record<string, unknown>)[key] = value;
      }
    } else {
      machine = machines.set(
        stateMachineName,
        new aasmKlass(this, stateMachineName, store.machine(stateMachineName)!, options, block),
      );
    }
    if (block) block(machine);
    return machine;
  },
};

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface AASM extends AASMRecord {}

export class AASM {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  /** @inventedArm if — PERMANENT */
  static [included](base: AASMClass): void {
    extend(base, ClassMethods);

    if (StateMachineStore.fetch(base, true) === null) StateMachineStore.register(base);

    Persistence.loadPersistence(base);
  }

  /** @missingRailsName class — PERMANENT */
  aasm(name = "default"): InstanceBase {
    if (!StateMachineStore.fetch(rbObjClass(this), true).machine(name)) {
      throw new UnknownStateMachineError(
        `There is no state machine with the name '${name}' defined in ${this.constructor.name}!`,
      );
    }
    const machines = (hiddenIvarGet(this, "aasm") ?? hiddenIvarSet(this, "aasm", new Map())) as Map<
      string,
      InstanceBase
    >;
    return machines.computeIfAbsent(name, () => new InstanceBase(this, name));
  }

  initializeDup(other: object): void {
    hiddenIvarSet(this, "aasm", new Map());
    rbCallSuper(this, AASM.prototype.initializeDup, other);
  }

  /** @internal */
  processArgs(event: Event, fromState: string | null, ...args: unknown[]): unknown[] {
    if (typeof args[0] !== "string") return args;
    if (
      event
        .transitionsFromState(fromState)
        .flatMap((transition) => transition.to)
        .includes(args[0])
    ) {
      return args.slice(1);
    }
    return args;
  }

  /**
   * @internal
   * @inventedArm fork — PERMANENT
   */
  async aasmFireEvent(
    stateMachineName: string,
    eventName: string,
    options: FireEventOptions,
    ...args: unknown[] | [...unknown[], () => unknown]
  ): Promise<boolean> {
    let block: ReturnType<typeof blockArg>[1];
    [args, block] = blockArg(args);
    const klass = this.constructor as unknown as AASMClass;
    const event = klass.aasm(stateMachineName).stateMachine.events[eventName];
    return Fiber.fork(Transition.FAILURES_KEY, async () => {
      Fiber.set(Transition.FAILURES_KEY, new globalThis.Map());
      const processArgs = (): unknown[] =>
        this.processArgs(event, this.aasm(stateMachineName).currentState, ...args);
      try {
        const oldState = this.aasm(stateMachineName).stateObjectForName(
          this.aasm(stateMachineName).currentState,
        );

        await this.fireDefaultCallbacks(event, ...processArgs());

        const mayFireTo = await event.mayFire(this, ...args);
        if (mayFireTo) {
          await this.fireExitCallbacks(oldState, ...processArgs());
          const newStateName = await event.fire(this, { mayFire: mayFireTo }, ...args);
          if (newStateName !== null) {
            return await this.aasmFired(
              stateMachineName,
              event,
              oldState,
              newStateName,
              options,
              ...args,
              ...(block ? [block] : []),
            );
          } else {
            return await this.aasmFailed(
              stateMachineName,
              eventName,
              oldState,
              event.failedCallbacks,
            );
          }
        } else {
          return await this.aasmFailed(
            stateMachineName,
            eventName,
            oldState,
            event.failedCallbacks,
          );
        }
      } catch (e) {
        if (throwDataP(e) || (e instanceof Exception && !(e instanceof StandardError))) throw e;
        if (
          !rtest(await event.fireCallbacks("error", this, e, ...processArgs())) &&
          !rtest(await event.fireGlobalCallbacks("errorOnAllEvents", this, e, ...processArgs()))
        ) {
          throw e;
        }
        return false;
      } finally {
        await event.fireCallbacks("ensure", this, ...processArgs());
        await event.fireGlobalCallbacks("ensureOnAllEvents", this, ...processArgs());
      }
    });
  }

  /** @internal */
  async fireDefaultCallbacks(event: Event, ...processedArgs: unknown[]): Promise<void> {
    await event.fireGlobalCallbacks("beforeAllEvents", this, ...processedArgs);

    await event.fireCallbacks("before", this, ...processedArgs);
  }

  /** @internal */
  async fireExitCallbacks(oldState: State, ...processedArgs: unknown[]): Promise<void> {
    await oldState.fireCallbacks("beforeExit", this, ...processedArgs);
    await oldState.fireCallbacks("exit", this, ...processedArgs);
  }

  /** @internal */
  async aasmFired(
    stateMachineName: string,
    event: Event,
    oldState: State,
    newStateName: string,
    options: FireEventOptions,
    ...args: unknown[] | [...unknown[], () => unknown]
  ): Promise<boolean> {
    let block: ReturnType<typeof blockArg>[1];
    [args, block] = blockArg(args);
    const persist = options.persist;

    const newState = this.aasm(stateMachineName).stateObjectForName(newStateName);
    const callbackArgs = this.processArgs(event, this.aasm(stateMachineName).currentState, ...args);

    await newState.fireCallbacks("beforeEnter", this, ...callbackArgs);

    await newState.fireCallbacks("enter", this, ...callbackArgs);

    let persistSuccessful = true;
    if (persist) {
      persistSuccessful =
        await this.aasm(stateMachineName).setCurrentStateWithPersistence(newStateName);
      if (persistSuccessful) {
        if (block) await block();
        await event.fireCallbacks("beforeSuccess", this, ...callbackArgs);
        await event.fireTransitionCallbacks(
          this,
          ...this.processArgs(event, oldState.name, ...args),
        );
        await event.fireCallbacks("success", this, ...callbackArgs);
      }
    } else {
      this.aasm(stateMachineName).currentState = newStateName;
      if (block) await block();
    }

    const bindingEvent = event.options.bindingEvent;
    if (bindingEvent != null) {
      await rbFSend(this, `${camelized(bindingEvent)}${persist ? "Bang" : ""}`);
    }

    if (persistSuccessful) {
      await oldState.fireCallbacks("afterExit", this, ...callbackArgs);
      await newState.fireCallbacks("afterEnter", this, ...callbackArgs);
      await event.fireCallbacks("after", this, ...this.processArgs(event, oldState.name, ...args));
      await event.fireGlobalCallbacks(
        "afterAllEvents",
        this,
        ...this.processArgs(event, oldState.name, ...args),
      );

      if (rbObjRespondTo(this, "aasmEventFired")) {
        await (this as unknown as EventHooks).aasmEventFired(
          event.name,
          oldState.name,
          this.aasm(stateMachineName).currentState,
        );
      }
    } else {
      if (rbObjRespondTo(this, "aasmEventFailed")) {
        await (this as unknown as EventHooks).aasmEventFailed(event.name, oldState.name);
      }
    }

    return persistSuccessful;
  }

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  async aasmFailed(
    stateMachineName: string,
    eventName: string,
    oldState: State,
    failures: readonly unknown[] = [],
  ): Promise<false> {
    if (rbObjRespondTo(this, "aasmEventFailed")) {
      await (this as unknown as EventHooks).aasmEventFailed(eventName, oldState.name);
    }

    if (
      rtest(
        StateMachineStore.fetch(rbObjClass(this), true).machine(stateMachineName)!.config
          .whinyTransitions,
      )
    ) {
      throw new InvalidTransition(this, eventName, stateMachineName, failures);
    } else {
      return false;
    }
  }
}
Object.defineProperty(AASM, "ClassMethods", { value: ClassMethods });

export { Base } from "./base.js";
export { Configuration } from "./configuration.js";
export * from "./errors.js";
export { InstanceBase } from "./instance-base.js";
export { Localizer } from "./localizer.js";
export { StateMachine } from "./state-machine.js";
export { StateMachineStore } from "./state-machine-store.js";
export { VERSION } from "./version.js";
export type { AASMClassMethods, AASMMethods, AASMShape } from "./aasm-methods.js";
export type * from "./namespaces.js";

import { constSet } from "@blazetrails/ruby-compat/include";
import { LOAD_PATH } from "@blazetrails/ruby-compat/load";
import { TopLevel } from "@blazetrails/ruby-compat/object";
constSet(TopLevel, "AASM", AASM);

const Core = {};
constSet(AASM, "Core", Core);
constSet(Core, "Invokers", {});

const LIB = File.expandPath(decodeURIComponent(new URL(".", import.meta.url).pathname));
if (!LOAD_PATH.includes(LIB)) LOAD_PATH.push(LIB);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ClassMethods, null, "AASM::ClassMethods"]]);
