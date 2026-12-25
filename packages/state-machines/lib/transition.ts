import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import {
  rbObjClass,
  isPlainHash,
  rbDefineInspectCustom,
  rbInspect,
  rbObjClassname,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import type { Branch } from "./branch.js";
import type { Callback, CallbackType } from "./callback.js";
import type { Event } from "./event.js";
import type { Machine } from "./machine.js";
import type { RefusalReason, StateName } from "./namespaces.js";
import type { State } from "./state.js";
import { symInspect } from "./sym-inspect.js";
import { TransitionCollection } from "./transition-collection.js";

/** @noRailsEquivalent PERMANENT */
export interface ActionResult {
  result?: unknown;
  success?: unknown;
}

/** @noRailsEquivalent PERMANENT */
export type ActionBlock = () => ActionResult | Promise<ActionResult>;

/** @noRailsEquivalent PERMANENT */
export interface TransitionAttributes {
  object: object;
  attribute: string;
  event: string;
  from: unknown;
  to: unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface TransitionContext {
  on: string;
  from: StateName;
  to: StateName;
}

export class Transition {
  readonly object: object;
  readonly machine: Machine;
  readonly from: unknown;
  readonly to: unknown;
  readonly branch: Branch | null;
  args: unknown[];
  refusal: RefusalReason | null = null;
  private _result: unknown = null;
  private _transient: boolean;
  private _event: Event;
  private _fromState: State;
  private _toState: State;
  private _beforeRun = false;
  private _persisted = false;
  private _afterRun = false;
  private _success: unknown = null;
  private _beforeCallbacks: Callback[] | null = null;
  private _previewed: Set<Callback> | null = null;
  private _attributes: TransitionAttributes | null = null;
  private _context: TransitionContext | null = null;

  constructor(
    object: object,
    machine: Machine,
    event: string,
    fromName: StateName,
    toName: StateName,
    readState = true,
    { branch = null }: { branch?: Branch | null } = {},
  ) {
    this.object = object;
    this.machine = machine;
    this.branch = branch;
    this.args = [];
    this._transient = false;

    this._event = machine.events.fetch(event);

    this._fromState = machine.states.fetch(fromName);
    this.from = readState ? machine.read(object, "state") : this._fromState.value();

    this._toState = machine.states.fetch(toName);
    this.to = this._toState.value();

    this.reset();
  }

  get result(): unknown {
    return this._result;
  }

  get attribute(): string {
    return this.machine.attribute();
  }

  get action(): string | null {
    return this.machine.action;
  }

  get event(): string {
    return this._event.name;
  }

  get qualifiedEvent(): string {
    return this._event.qualifiedName;
  }

  /** @missingRailsName class — PERMANENT */
  get humanEvent(): string {
    return this._event.humanName(rbObjClass(this.object));
  }

  get fromName(): StateName {
    return this._fromState.name;
  }

  get qualifiedFromName(): StateName {
    return this._fromState.qualifiedName;
  }

  /** @missingRailsName class — PERMANENT */
  get humanFromName(): string {
    return this._fromState.humanName(rbObjClass(this.object));
  }

  get toName(): StateName {
    return this._toState.name;
  }

  get qualifiedToName(): StateName {
    return this._toState.qualifiedName;
  }

  /** @missingRailsName class — PERMANENT */
  get humanToName(): string {
    return this._toState.humanName(rbObjClass(this.object));
  }

  isLoopback(): boolean {
    return this.fromName === this.toName;
  }

  isTransient(): boolean {
    return this._transient;
  }

  set transient(transient: boolean) {
    this._transient = transient;
  }

  get attributes(): TransitionAttributes {
    return (this._attributes ??= {
      object: this.object,
      attribute: this.attribute,
      event: this.event,
      from: this.from,
      to: this.to,
    });
  }

  async perform(...args: unknown[]): Promise<this | false> {
    const last = args.at(-1);
    let runAction: unknown = true;
    if (typeof last === "boolean") {
      runAction = args.pop();
    } else if (isPlainHash(last) && Object.hasOwn(last, "runAction")) {
      runAction = last.runAction;
      delete last.runAction;
    }

    this.args = args;

    return rtest(
      await new TransitionCollection([this], {
        useTransactions: this.machine.useTransactions,
        actions: rtest(runAction),
      }).perform(),
    )
      ? this
      : false;
  }

  withinTransaction(block: () => unknown): unknown {
    return this.machine.withinTransaction(this.object, block);
  }

  async runCallbacks(
    options: { before?: boolean; after?: boolean } | ActionBlock = {},
    block: ActionBlock | null = null,
  ): Promise<boolean> {
    if (typeof options === "function") {
      block = options;
      options = {};
    }
    options = { before: true, after: true, ...options };
    if (options.before && !options.after) return this.preview(block);

    let halted = false;
    if (options.before) {
      this._success = false;
      try {
        halted = !rtest(
          await kernelCatch(":halt", async () => {
            await this.before(0, block);
            return true;
          }),
        );
      } finally {
        this._previewed = null;
      }
    }

    if (
      (!(this._beforeRun && halted) || !rtest(this._success)) &&
      (options.after || !rtest(this._success))
    ) {
      await this.after();
    }

    return this._beforeRun;
  }

  persist(): void {
    if (this._persisted) return;

    this.machine.write(this.object, "state", this.to);
    this._persisted = true;
  }

  isPersisted(): boolean {
    return this._persisted;
  }

  rollback(): void {
    this.reset();
    this.machine.write(this.object, "state", this.from);
  }

  reset(): void {
    this._beforeRun = this._persisted = this._afterRun = false;
    this._beforeCallbacks = null;
    this._previewed = null;
  }

  equals(other: unknown): boolean {
    return (
      other instanceof Transition &&
      other.constructor === this.constructor &&
      rbEqual(other.object, this.object) &&
      other.machine === this.machine &&
      other.fromName === this.fromName &&
      other.toName === this.toName &&
      other.event === this.event
    );
  }

  inspect(): string {
    return `#<${rbObjClassname(this)} attribute=${symInspect(this.attribute)} event=${symInspect(this.event)} from=${rbInspect(this.from ?? null)} from_name=${symInspect(this.fromName)} to=${rbInspect(this.to ?? null)} to_name=${symInspect(this.toName)}>`;
  }

  isPreviewed(): boolean {
    return this._previewed !== null;
  }

  async completeDeferredAfterCallbacks(): Promise<void> {
    if (this.isPreviewed()) {
      await this.runCallbacks({ after: true });
    } else {
      await this.after();
    }
  }

  /** @internal */
  private async preview(block: ActionBlock | null): Promise<boolean> {
    const previewed = new Set(this._previewed);
    this._previewed = null;

    const halted = !rtest(
      await kernelCatch(":halt", async () => {
        for (const callback of this.beforeCallbacks()) {
          if (callback.type === "around" || previewed.has(callback)) continue;

          previewed.add(callback);
          await callback.call(this.object, this.context(), [this]);
        }

        const action: ActionResult = { success: true, ...(block === null ? {} : await block()) };
        this._result = action.result ?? null;
        this._success = action.success;
        return true;
      }),
    );
    if (halted) this._success = false;

    if (rtest(this._success)) {
      this._previewed = previewed;
    } else {
      await this.after();
      this._afterRun = false;
    }
    return !halted;
  }

  /** @internal */
  private async before(index = 0, block: ActionBlock | null = null): Promise<boolean | null> {
    if (this._beforeRun) return null;

    const callback = this.beforeCallbacks()[index];

    if (callback !== undefined) {
      if (callback.type === "around") {
        const applied = await callback.call(this.object, this.context(), [this], async () => {
          await this.before(index + 1, block);

          if (!rtest(this._success)) kernelThrow(":halt");
        });

        return applied ? null : this.before(index + 1, block);
      } else {
        if (!this._previewed?.has(callback)) {
          await callback.call(this.object, this.context(), [this]);
        }
        return this.before(index + 1, block);
      }
    } else {
      if (block !== null) {
        const action: ActionResult = { success: true, ...(await block()) };
        this._result = action.result ?? null;
        this._success = action.success;
      } else {
        this._success = true;
      }

      return (this._beforeRun = true);
    }
  }

  /** @internal */
  private async after(): Promise<void> {
    if (this._afterRun) return;

    await kernelCatch(":halt", async () => {
      const callbacks = rtest(this._success)
        ? [...this.branchCallbacks("after"), ...this.machine.callbacks.after]
        : this.machine.callbacks.failure;
      for (const callback of callbacks) await callback.call(this.object, this.context(), [this]);
    });

    this._afterRun = true;
  }

  /** @internal */
  private context(): TransitionContext {
    return (this._context ??= { on: this.event, from: this.fromName, to: this.toName });
  }

  /** @internal */
  private beforeCallbacks(): Callback[] {
    return (this._beforeCallbacks ??= [
      ...this.machine.callbacks.before,
      ...this.branchCallbacks("before", "around"),
    ]);
  }

  /** @internal */
  private branchCallbacks(...types: CallbackType[]): Callback[] {
    if (this.branch === null) return [];

    return this.branch.callbacks.filter((callback) => types.includes(callback.type));
  }
}
rbDefineInspectCustom(Transition);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Transition, null, "StateMachines::Transition"]]);
