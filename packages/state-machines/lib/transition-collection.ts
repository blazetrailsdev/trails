import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { kernelCatch, kernelThrow, throwDataP } from "@blazetrails/ruby-compat/kernel-catch";
import { rbFSend, rbObjIvarGet, rbObjIvarSet, rtest } from "@blazetrails/ruby-compat/object";
import type { RefusalReason } from "./namespaces.js";
import { OptionsValidator } from "./options-validator.js";
import type { Transition } from "./transition.js";
import { TransitionClaim } from "./transition-claim.js";

/** @noRailsEquivalent PERMANENT */
export interface TransitionCollectionOptions {
  actions?: boolean;
  after?: boolean;
  useTransactions?: boolean | null;
}

type PerformBlock = () => unknown;

export class TransitionCollection extends Array<Transition> {
  /** @noRailsEquivalent PERMANENT */
  static override get [Symbol.species](): ArrayConstructor {
    return Array;
  }

  static readonly RUNNING_ACTIONS_KEY = "state_machines_running_actions";

  readonly skipActions: boolean;
  readonly skipAfter: boolean;
  readonly useTransactions: boolean | null;
  readonly options: Required<TransitionCollectionOptions>;
  nestedRefusal: RefusalReason | null = null;
  protected results: Map<string | null, unknown> = new Map();
  protected _success: boolean | null = false;
  private _valid: boolean;
  private _actionsRun = false;
  private _haltedBy: Transition | null = null;

  constructor(
    transitions: readonly (Transition | false | null)[] = [],
    options: TransitionCollectionOptions = {},
  ) {
    super();

    this._valid = transitions.every((transition) => transition);
    for (const transition of transitions) if (transition) this.push(transition);

    const attributes = new Set(this.map((transition) => transition.attribute));
    if (attributes.size !== this.length) {
      throw new ArgumentError(
        "Cannot perform multiple transitions in parallel for the same state machine attribute",
      );
    }

    OptionsValidator.assertValidKeysBang(options, "actions", "after", "useTransactions");
    const given = { actions: true, after: true, useTransactions: true, ...options };
    this.skipActions = !given.actions;
    this.skipAfter = !given.after;
    this.useTransactions = given.useTransactions;
    this.options = given;

    this.forEach((transition) => {
      if (!transition.isPreviewed()) transition.reset();
    });
  }

  static reportNestedRefusal(object: object, reason: RefusalReason | null): void {
    if (reason === null) return;

    const running = [...(Fiber.get<TransitionCollection[]>(this.RUNNING_ACTIONS_KEY) ?? [])]
      .reverse()
      .find((collection) => collection.object === object);
    if (running !== undefined) running.nestedRefusal ??= reason;
  }

  /** @inventedArm fork — PERMANENT */
  async perform(block: PerformBlock | null = null): Promise<unknown> {
    this.forEach((transition) => {
      transition.refusal = null;
    });
    return Fiber.fork(TransitionClaim.OWNER_KEY, async () => {
      let claims: TransitionClaim[] | null = null;
      try {
        claims = TransitionClaim.claim(this, (transition) => {
          transition.refusal = "contended";
        });
        if (claims === null) return false;

        const result = await this.performTransitions(block);
        if (!this.isSuccess()) this.assignRefusals();
        return result;
      } finally {
        this.recordRefusals();
        if (claims !== null) TransitionClaim.release(claims);
      }
    });
  }

  get object(): object {
    return this[0].object;
  }

  /** @internal */
  private async performTransitions(block: PerformBlock | null): Promise<unknown> {
    this.reset();

    if (this.isValid()) {
      if (this.isUseEventAttributes() && block === null) {
        this.forEach((transition) => {
          transition.transient = true;
          transition.machine.write(this.object, "eventTransition", transition);
        });

        this._actionsRun = true;
        await this.runActions();
      } else {
        await this.withinTransaction(async () => {
          await kernelCatch(":halt", () => this.runCallbacks(0, block));
          if (!this.isSuccess()) this.rollback();
        });
      }
    }

    const actions = this.actions();
    if (actions.length === 1 && this.results.has(actions[0])) {
      return this.results.get(actions[0]);
    } else {
      return this.isSuccess();
    }
  }

  /** @internal */
  private isValid(): boolean {
    return this._valid;
  }

  /** @internal */
  protected isSuccess(): boolean | null {
    return this._success;
  }

  /** @internal */
  private actions(): (string | null)[] {
    return this.length === 0 ? [null] : [...new Set(this.map((transition) => transition.action))];
  }

  /** @internal */
  private isUseEventAttributes(): boolean {
    return (
      !this.skipActions &&
      !this.skipAfter &&
      this.actions().every((action) => action !== null) &&
      this.actions().length === 1 &&
      this[0].machine.isActionHook()
    );
  }

  /** @internal */
  protected reset(): void {
    this.results = new Map();
    this._success = false;
    this._actionsRun = false;
    this._haltedBy = null;
    this.nestedRefusal = null;
  }

  /** @internal */
  private assignRefusals(): void {
    if (this.some((transition) => transition.refusal !== null)) return;

    if (this._actionsRun) {
      const reason = this.nestedRefusal ?? "actionFailed";
      this.forEach((transition) => {
        transition.refusal = reason;
      });
    } else if (this._haltedBy !== null) {
      this._haltedBy.refusal = "halted";
    }
  }

  /** @internal */
  private recordRefusals(): void {
    this.forEach((transition) => {
      transition.machine.events
        .fetch(transition.event)
        .recordRefusal(transition.object, transition.refusal);
    });
  }

  /** @internal */
  protected async runCallbacks(index = 0, block: PerformBlock | null = null): Promise<void> {
    const transition = this[index];
    if (transition !== undefined) {
      const callbackResult = await transition.runCallbacks({ after: !this.skipAfter }, async () => {
        await this.runCallbacks(index + 1, block);
        return { result: this.results.get(transition.action), success: this.isSuccess() };
      });

      if (!callbackResult) {
        this._haltedBy ??= transition;
        kernelThrow(":halt");
      }
    } else {
      this.persist();
      this._actionsRun = true;
      await this.runActions(block);
    }
  }

  /** @internal */
  protected persist(): void {
    this.forEach((transition) => transition.persist());
  }

  /** @internal */
  private async runActions(block: PerformBlock | null = null): Promise<void> {
    await this.catchExceptions(async () => {
      if (block !== null) {
        const result = await block();
        for (const action of this.actions()) this.results.set(action, result);
        this._success = rtest(result);
      } else {
        for (const action of this.actions()) {
          if (action === null || this.skipActions) continue;
          this.results.set(action, await rbFSend(this.object, action));
        }
        this._success = [...this.results.values()].every((result) => rtest(result));
      }
    });
  }

  /** @internal */
  protected rollback(): void {
    this.forEach((transition) => transition.rollback());
  }

  /**
   * @internal
   * @inventedArm fork — PERMANENT
   */
  private async catchExceptions<T>(block: () => Promise<T>): Promise<T> {
    const key = TransitionCollection.RUNNING_ACTIONS_KEY;
    try {
      return await Fiber.fork(key, async () => {
        const running = [...(Fiber.get<TransitionCollection[]>(key) ?? [])];
        Fiber.set(key, running);
        running.push(this);
        try {
          return await block();
        } finally {
          running.pop();
        }
      });
    } catch (error) {
      if (throwDataP(error)) throw error;

      this.rollback();
      this.forEach((transition) => {
        transition.refusal ??= "actionFailed";
      });
      throw error;
    }
  }

  /** @internal */
  private async withinTransaction(block: () => Promise<unknown>): Promise<unknown> {
    if (this.useTransactions && this.length > 0) {
      return this[0].withinTransaction(async () => {
        await block();
        return this.isSuccess();
      });
    } else {
      return block();
    }
  }
}

export class AttributeTransitionCollection extends TransitionCollection {
  private _beforeRun = false;

  constructor(
    transitions: readonly (Transition | false | null)[] = [],
    options: TransitionCollectionOptions = {},
  ) {
    super(transitions, { useTransactions: false, actions: false, ...options });
  }

  override async perform(block: PerformBlock | null = null): Promise<unknown> {
    const result = await super.perform(block);
    if (this.length > 0 && !this.isSuccess()) {
      TransitionCollection.reportNestedRefusal(
        this.object,
        this.find((transition) => transition.refusal !== null)?.refusal ?? null,
      );
    }
    return result;
  }

  /** @internal */
  protected override async runCallbacks(
    index = 0,
    block: PerformBlock | null = null,
  ): Promise<void> {
    if (index === 0) {
      this.forEach((transition) => {
        transition.machine.write(this.object, "event", null);
        transition.machine.write(this.object, "eventTransition", null);
      });

      if (this.length > 0) {
        rbObjIvarSet(this.object, "@_state_machine_event_transitions", null);
      }

      try {
        await super.runCallbacks(index, block);
      } catch (error) {
        if (!throwDataP(error)) {
          if (!this._beforeRun) this.rollback();
          this._success = null;
        }
        throw error;
      }

      if (this.skipAfter && this.isSuccess()) {
        this.forEach((transition) => {
          transition.machine.write(this.object, "eventTransition", transition);
        });

        if (this.length > 0) {
          const transitionsByMachine = (rbObjIvarGet(
            this.object,
            "@_state_machine_event_transitions",
          ) ?? {}) as Record<string, Transition>;
          this.forEach((transition) => {
            transitionsByMachine[transition.machine.name] = transition;
          });
          rbObjIvarSet(this.object, "@_state_machine_event_transitions", transitionsByMachine);
        }
      }

      if (!this.skipAfter) await this.completeNestedTransitions();
    } else {
      await super.runCallbacks(index, block);
    }
  }

  /** @internal */
  private async completeNestedTransitions(): Promise<void> {
    if (this.length === 0 || !this.isSuccess()) return;

    const pending = rbObjIvarGet(this.object, "@_state_machine_event_transitions") as Record<
      string,
      Transition
    > | null;
    if (pending === null) return;

    const machines = this.map((transition) => transition.machine);
    for (const transition of Object.values(pending)) {
      if (machines.includes(transition.machine)) continue;

      transition.machine.write(this.object, "eventTransition", null);
      await transition.completeDeferredAfterCallbacks();
    }
    rbObjIvarSet(this.object, "@_state_machine_event_transitions", null);
  }

  /** @internal */
  protected override persist(): void {
    this._beforeRun = true;
    super.persist();
  }

  /** @internal */
  protected override reset(): void {
    super.reset();
    this._beforeRun = false;
  }

  /** @internal */
  protected override rollback(): void {
    super.rollback();
    this.forEach((transition) => {
      if (!transition.isTransient()) {
        transition.machine.write(this.object, "event", transition.event);
      }
    });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => AttributeTransitionCollection, null, "StateMachines::AttributeTransitionCollection"],
  [() => TransitionCollection, null, "StateMachines::TransitionCollection"],
]);
