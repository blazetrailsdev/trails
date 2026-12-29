import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { include, rbObjDup, type Included } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { isPlainHash, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { DslHelper } from "../dsl-helper.js";
import type { AASMRecord, TransitionBlock, TransitionOptions } from "../namespaces.js";
import type { Event } from "./event.js";
import { Invoker, type InvokerOptions } from "./invoker.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Transition extends Included<typeof DslHelper> {}

export class Transition {
  /** @noRailsEquivalent PERMANENT */
  static readonly FAILURES_KEY = "aasm_failures";

  readonly from: string | null;
  readonly to: string | readonly string[] | null;
  readonly event: Event;
  opts: TransitionOptions;
  private _failures: unknown[];
  private _guards: unknown[];
  private _unless: unknown[];
  private _after: unknown;
  private _success: unknown;

  constructor(event: Event, opts: TransitionOptions, block: TransitionBlock | null = null) {
    if (block) {
      this.addOptionsFromDsl(opts, ["onTransition", "guard", "after", "success"], block);
    }

    this.event = event;
    this.from = (opts.from ?? null) as string | null;
    this.to = opts.to ?? null;
    this._guards = [
      ...rbFArray(opts.guards ?? null),
      ...rbFArray(opts.guard ?? null),
      ...rbFArray(opts.if ?? null),
    ];
    this._unless = rbFArray(opts.unless ?? null);
    this._failures = [];

    if (opts.onTransition != null) {
      warn("[DEPRECATION] :on_transition is deprecated, use :after instead");
      opts.after = [
        ...rbFArray(opts.after ?? null),
        ...rbFArray(opts.onTransition),
      ] as TransitionOptions["after"];
    }
    const after = rbFArray(opts.after ?? null);
    this._after = after.length === 1 ? after[0] : after;

    const success = rbFArray(opts.success ?? null);
    this._success = success.length === 1 ? success[0] : success;

    this.opts = opts;
  }

  get options(): TransitionOptions {
    return this.opts;
  }

  /** @inventedArm if — PERMANENT */
  get failures(): unknown[] {
    const forked = Fiber.get<Map<Transition, unknown[]>>(Transition.FAILURES_KEY);
    if (forked === null) return this._failures;
    let failures = forked.get(this);
    if (failures === undefined) forked.set(this, (this._failures = failures = []));
    return failures;
  }

  initializeCopy(orig: Transition): void {
    this._guards = [...this._guards];
    this._unless = [...this._unless];
    this.opts = {};
    for (const [name, setting] of Object.entries(orig.opts)) {
      this.opts[name] =
        isPlainHash(setting) || Array.isArray(setting) ? rbObjDup(setting) : setting;
    }
  }

  /** @inventedArm if — PERMANENT */
  isAllowed(obj: object, ...args: unknown[]): boolean | Promise<boolean> {
    const unless = (allowed: unknown): boolean | Promise<boolean> =>
      rtest(allowed) &&
      (this.invokeCallbacksCompatibleWithGuard(this._unless, obj, args, {
        unless: true,
      }) as boolean | Promise<boolean>);
    const allowed = this.invokeCallbacksCompatibleWithGuard(this._guards, obj, args, {
      guard: true,
    });
    return allowed instanceof Promise ? allowed.then(unless) : unless(allowed);
  }

  /** @inventedArm if — PERMANENT */
  execute(obj: object, ...args: unknown[]): unknown {
    const after = (): unknown => this.invokeCallbacksCompatibleWithGuard(this._after, obj, args);
    const executed = this.invokeCallbacksCompatibleWithGuard(
      this.event.stateMachine.globalCallbacks.afterAllTransitions,
      obj,
      args,
    );
    return executed instanceof Promise ? executed.then(after) : after();
  }

  equals(obj: unknown): boolean {
    const { from, to } = obj as Transition;
    return this.from === from && this.to === to;
  }

  isFrom(value: unknown): boolean {
    return this.from === value;
  }

  invokeSuccessCallbacks(obj: object, ...args: unknown[]): unknown {
    return this._fireCallbacks(this._success, obj, args);
  }

  /** @internal */
  private invokeCallbacksCompatibleWithGuard(
    code: unknown,
    record: object,
    args: readonly unknown[],
    options: InvokerOptions = {},
  ): unknown {
    if (rbObjRespondTo(record, "aasm")) {
      const aasm = (record as AASMRecord).aasm(this.event.stateMachine.name);
      if (rbObjRespondTo(aasm, "fromState")) aasm.fromState = this.from;
      if (rbObjRespondTo(aasm, "toState")) aasm.toState = this.to;
    }

    return new Invoker(code, record, args)
      .withOptions(options)
      .withFailures(this.failures)
      .invoke();
  }

  /** @internal */
  private _fireCallbacks(code: unknown, record: object, args: readonly unknown[]): unknown {
    return new Invoker(code, record, args).invoke();
  }
}
include(Transition, DslHelper);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Transition, null, "AASM::Core::Transition"]]);
