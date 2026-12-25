import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbObjClone } from "@blazetrails/ruby-compat/include";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbModToS } from "@blazetrails/ruby-compat/object";
import type { Machine } from "../machine.js";
import type { MachineClass } from "../namespaces.js";
import { STDIORenderer, type Renderer } from "../stdio-renderer.js";
import { symInspect } from "../sym-inspect.js";
import type { MachineBlock, MachineOptions } from "./configuration.js";

const EXTENSION_OPTIONS: Readonly<Record<string, string>> = { async: "state_machines-async" };

/** @noRailsEquivalent PERMANENT */
export type Messages = Readonly<Record<string, string>>;

interface MachineStatics {
  new (
    ownerClass: object,
    name?: string,
    options?: MachineOptions | null,
    block?: MachineBlock | null,
  ): Machine;
  _defaultMessages?: Messages | null;
  _renderer?: Renderer | null;
  readonly defaultMessages: Messages;
  assertExtensionsLoadedBang(keys: readonly string[]): void;
}

export const ClassMethods = {
  findOrCreate(
    this: MachineStatics,
    ownerClass: object,
    name?: string | MachineOptions | MachineBlock | null,
    options?: MachineOptions | MachineBlock | null,
    block?: MachineBlock | null,
  ): Machine {
    if (typeof name === "function") {
      block = name;
      name = options = null;
    } else if (typeof options === "function") {
      block = options;
      options = null;
    }
    if (name != null && typeof name === "object") {
      if (typeof options !== "function") block ??= null;
      options = name;
      name = null;
    }
    options ??= {};
    block ??= null;
    const given = options;

    const { stateMachines } = ownerClass as Partial<MachineClass>;
    let machine: Machine | null = null;
    if (stateMachines !== undefined) {
      machine =
        (name != null ? stateMachines.get(name) : ([...stateMachines.values()][0] ?? null)) ?? null;
    }
    const machineName = name ?? "state";

    if (machine !== null) {
      const reopenable = machine.reopenOptions();
      const unsupported = Object.keys(given).filter((key) => !reopenable.includes(key));
      this.assertExtensionsLoadedBang(unsupported);
      if (unsupported.length > 0) {
        throw new ArgumentError(
          `Cannot change ${unsupported.map(symInspect).join(", ")} of existing state machine ` +
            `${symInspect(machineName)} on ${rbModToS(ownerClass as MachineClass)}; reopening it accepts only ${reopenable.map(symInspect).join(", ")}`,
        );
      }

      if (machine.ownerClass !== ownerClass && (Object.keys(given).length > 0 || block !== null)) {
        machine = rbObjClone(machine);
        machine.ownerClass = ownerClass as MachineClass;
      }

      machine.reopen(given);

      block?.(machine);
    } else {
      machine = new this(ownerClass, machineName, given, block);
    }

    return machine;
  },

  draw(..._args: unknown[]): never {
    throw new NotImplementedError();
  },

  assertExtensionsLoadedBang(keys: readonly string[]): void {
    const option = keys.find((key) => Object.hasOwn(EXTENSION_OPTIONS, key));
    if (option === undefined) return;

    const gemName = EXTENSION_OPTIONS[option];
    throw new ArgumentError(
      `The ${symInspect(option)} state machine option is provided by the ${gemName} gem, ` +
        `which is not loaded; add it to your Gemfile and require '${gemName}'`,
    );
  },

  get defaultMessages(): Messages {
    return ((this as unknown as MachineStatics)._defaultMessages ??= Object.freeze({
      invalid: "is invalid",
      invalidEvent: "cannot transition when %s",
      invalidTransition: 'cannot transition via "%1$s"',
    }));
  },

  set defaultMessages(messages: Messages) {
    (this as unknown as MachineStatics)._defaultMessages = this.deepFreezeHash(messages);
  },

  replaceMessages(messageHash: Messages): Messages {
    const klass = this as unknown as MachineStatics;
    const currentMessages = klass._defaultMessages ?? {};
    const mergedMessages = { ...currentMessages, ...messageHash };
    return (klass._defaultMessages = this.deepFreezeHash(mergedMessages));
  },

  get renderer(): Renderer {
    return (this as unknown as MachineStatics)._renderer ?? STDIORenderer;
  },

  set renderer(renderer: Renderer | null) {
    (this as unknown as MachineStatics)._renderer = renderer;
  },

  /** @internal */
  deepFreezeHash(hash: Messages): Messages {
    return Object.freeze({ ...hash });
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ClassMethods, null, "StateMachines::Machine::ClassMethods"]]);
