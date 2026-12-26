import type { Base } from "@blazetrails/activerecord";
import { camelize, isPresent } from "@blazetrails/activesupport";
import type { Included } from "@blazetrails/ruby-compat/include";
import { slice } from "@blazetrails/ruby-compat/hash";
import { rbModName, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { Callable } from "@blazetrails/state-machines/eval-helpers";
import type { Machine } from "@blazetrails/state-machines/machine";
import type { Transition } from "@blazetrails/state-machines/transition";
import { Backend } from "./backend.js";
import { Journal } from "./journal.js";
import { Owner } from "./owner.js";

/** @noRailsEquivalent PERMANENT */
export interface AuditTrailOptions {
  class?: unknown;
  ownerClass?: typeof Base;
  context?: string | readonly string[];
  initial?: boolean;
  if?: Callable;
  as?: string;
}

declare module "@blazetrails/state-machines/machine" {
  interface Machine extends Included<typeof TransitionAuditing> {
    /** @internal */
    _backend?: Backend;
    /** @internal */
    _auditTrailOptions?: Readonly<{ initial: boolean; if: Callable | null }>;
  }
}

export const TransitionAuditing = {
  auditTrail(this: Machine, options: AuditTrailOptions = {}): void {
    if (isPresent(options.class) && typeof options.class !== "function") {
      throw new RuntimeError(`:class option[${options.class}] must be a class (not a string).`);
    }

    const transitionClass =
      (options.class as typeof Base | undefined) ?? this.defaultTransitionClass();
    const auditOwnerClass = options.ownerClass ?? (this.ownerClass as unknown as typeof Base);

    this._backend = Backend.createFor(
      transitionClass,
      auditOwnerClass,
      slice(options as Record<string, unknown>, "context", "as"),
    );
    this._auditTrailOptions = Object.freeze({
      initial: options.initial !== false,
      if: options.if ?? null,
    });

    this.beforeTransition((object: object, transition: Transition) =>
      Journal.of(object).note(transition),
    );
    this.afterFailure((object: object, transition: Transition) =>
      Journal.of(object).forget(transition),
    );

    Owner.install(this.ownerClass as unknown as typeof Base);
  },

  backend(this: Machine): Backend | null {
    return this._backend ?? null;
  },

  isAuditTrail(this: Machine): boolean {
    return this._auditTrailOptions != null;
  },

  /** @internal */
  async auditInitial(this: Machine, object: object): Promise<void> {
    if (!(
      this._auditTrailOptions!.initial &&
      this.action !== null &&
      (await this.isAuditLoggable(object))
    )) {
      return;
    }

    const first = Journal.of(object).firstPersisted(this.name);
    const initial = first !== null ? first.from : this.read(object, "state");
    if (initial != null) {
      await this.backend()!.log(
        object,
        new Journal.InitialTransition({ namespace: this.namespace, to: initial }),
      );
    }
  },

  /** @internal */
  async auditWrite(this: Machine, object: object, transition: Transition): Promise<void> {
    if (await this.isAuditLoggable(object, transition)) {
      await this.backend()!.log(object, transition);
    }
  },

  /** @internal */
  async isAuditLoggable(
    this: Machine,
    object: object,
    transition: Transition | null = null,
  ): Promise<boolean> {
    const condition = this._auditTrailOptions!.if;
    return (
      condition === null ||
      rtest(await this.evaluateMethodWithEventArgs(object, condition, transition?.args ?? []))
    );
  },

  /**
   * @internal
   * @missingRailsCall constantize — PERMANENT
   */
  defaultTransitionClass(this: Machine): string {
    const ownerClass = this.ownerClass as unknown as typeof Base;
    const ownerClassOrBaseClass = rbObjRespondTo(ownerClass, "baseClass")
      ? ownerClass.baseClass
      : ownerClass;
    return `${rbModName(ownerClassOrBaseClass)}${camelize(this.attribute())}Transition`;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => TransitionAuditing, null, "StateMachines::AuditTrail::TransitionAuditing"],
]);
