import { uniq } from "@blazetrails/ruby-compat/array";
import type { Branch, StateGuard, StateRequirement } from "@blazetrails/state-machines/branch";
import type { Callback, CallbackType } from "@blazetrails/state-machines/callback";
import type { Callable } from "@blazetrails/state-machines/eval-helpers";
import type { Event } from "@blazetrails/state-machines/event";
import type { Machine } from "@blazetrails/state-machines/machine";
import { LoopbackMatcher } from "@blazetrails/state-machines/matcher";
import type { StateName } from "@blazetrails/state-machines/namespaces";
import type { State } from "@blazetrails/state-machines/state";
import { Conditions } from "./conditions.js";
import { Labels } from "./labels.js";

const CALLBACK_TYPES = ["before", "around", "after"] as const;

/** @noRailsEquivalent PERMANENT */
export type ConditionTokens = { if: string[]; unless: string[] } & Partial<
  Record<Exclude<keyof Branch["stateGuards"], "if" | "unless">, StateGuard>
>;

/** @noRailsEquivalent PERMANENT */
export interface LabeledCallback {
  label: string;
  conditions: ConditionTokens;
}

/** @noRailsEquivalent PERMANENT */
export interface CallbackStep extends LabeledCallback {
  kind: CallbackType;
  phase: "enter" | "exit" | null;
  callback: Callback;
}

/** @noRailsEquivalent PERMANENT */
export type ByKind<T> = Record<(typeof CALLBACK_TYPES)[number], T[]>;

export const Introspection = {
  statesOf(machine: Machine): State[] {
    return machine.states.byPriority();
  },

  transitionPairs(machine: Machine, branch: Branch): [StateName, StateName][] {
    const stateNames = machine.states.map((state) => state.name);
    const sourceNames = Introspection.statesOf(machine).map((state) => state.name);

    return uniq(
      branch.stateRequirements.flatMap((requirement) =>
        requirement.from
          .filter(sourceNames)
          .map((from): [StateName, StateName] => [
            from,
            Introspection.toStateFor(requirement, from, stateNames),
          ]),
      ),
      ([from]) => from,
    );
  },

  eventTransitions(machine: Machine, event: Event): [StateName, StateName, Branch][] {
    let settled: StateName[] = [];
    return event.branches.flatMap((branch) => {
      const pairs = Introspection.transitionPairs(machine, branch).filter(
        ([from]) => !settled.includes(from),
      );
      if (pairs.length === 0) return [];

      if (!Introspection.isGuarded(branch)) {
        settled = [...new Set([...settled, ...pairs.map(([from]) => from)])];
      }
      return pairs.map(([from, to]): [StateName, StateName, Branch] => [from, to, branch]);
    });
  },

  isGuarded(branch: Branch): boolean {
    return Introspection.isConditional(Introspection.guardConditions(branch));
  },

  toStateFor(
    requirement: StateRequirement,
    from: StateName,
    stateNames: readonly StateName[],
  ): StateName {
    if (requirement.to instanceof LoopbackMatcher) return from;

    return requirement.to.filter([...new Set([from, ...stateNames])])[0] ?? null;
  },

  /** @missingRailsName reject — PERMANENT */
  guardConditions(branch: Branch): ConditionTokens {
    return {
      if: Labels.conditionTokens(Introspection.ifConditions(branch)),
      unless: Labels.conditionTokens(Introspection.unlessConditions(branch)),
      ...Object.fromEntries(
        Object.entries(branch.stateGuards).map(([kind, guard]) => [kind, { ...guard }]),
      ),
    };
  },

  ifConditions(branch: Branch): readonly Callable[] {
    return Conditions.conditionsOf(branch.ifCondition);
  },

  unlessConditions(branch: Branch): readonly Callable[] {
    return Conditions.conditionsOf(branch.unlessCondition);
  },

  async callbackSequence(
    machine: Machine,
    from: StateName,
    to: StateName,
    eventName: string,
    { branch }: { branch: Branch | null },
  ): Promise<CallbackStep[]> {
    const query = { from, to, on: eventName, guard: false };
    const live = async (callbacks: readonly Callback[]): Promise<Callback[]> => {
      const matching: Callback[] = [];
      for (const callback of callbacks) {
        if (await callback.branch.matches(null!, query)) matching.push(callback);
      }
      return matching;
    };
    const own = branch !== null ? branch.callbacks : [];
    const befores = [
      ...(await live(machine.callbacks.before)),
      ...own.filter((it) => it.type !== "after"),
    ].flatMap((callback) =>
      Introspection.callbackSteps(
        callback,
        callback.type,
        callback.type === "around" ? "enter" : null,
      ),
    );
    const exits = befores
      .filter((it) => it.phase === "enter")
      .reverse()
      .map((it): CallbackStep => ({ ...it, phase: "exit" }));
    const afters = [
      ...own.filter((it) => it.type === "after"),
      ...(await live(machine.callbacks.after)),
    ].flatMap((it) => Introspection.callbackSteps(it, "after", null));
    return [...befores, ...exits, ...afters];
  },

  callbackSteps(
    callback: Callback,
    kind: CallbackType,
    phase: CallbackStep["phase"],
  ): CallbackStep[] {
    const conditions = Introspection.guardConditions(callback.branch);
    return callback.callables.map((method) => ({
      kind,
      phase,
      label: Labels.actionLabel(method),
      conditions,
      callback,
    }));
  },

  async callbacks(
    machine: Machine,
    from: StateName,
    to: StateName,
    eventName: string,
    { branch }: { branch: Branch | null },
  ): Promise<ByKind<LabeledCallback>> {
    return Introspection.callbacksByKind(
      await Introspection.callbackSequence(machine, from, to, eventName, { branch }),
    );
  },

  callbacksByKind(sequence: readonly CallbackStep[]): ByKind<LabeledCallback> {
    sequence = sequence.filter((it) => it.phase !== "exit");
    return Object.fromEntries(
      CALLBACK_TYPES.map((type) => [
        type,
        sequence
          .filter((it) => it.kind === type)
          .map(({ label, conditions }) => ({ label, conditions })),
      ]),
    ) as ByKind<LabeledCallback>;
  },

  async callbackLabels(
    machine: Machine,
    from: StateName,
    to: StateName,
    eventName: string,
    { branch }: { branch: Branch | null },
  ): Promise<ByKind<string>> {
    return Introspection.labelsByKind(
      await Introspection.callbacks(machine, from, to, eventName, { branch }),
    );
  },

  labelsByKind(callbacks: ByKind<LabeledCallback>): ByKind<string> {
    return Object.fromEntries(
      Object.entries(callbacks).map(([kind, list]) => [
        kind,
        list.map((it) => Labels.callbackText(it)),
      ]),
    ) as ByKind<string>;
  },

  isConditional(conditions: ConditionTokens): boolean {
    return Object.values(conditions).some((it) => Object.keys(it).length > 0);
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Introspection, null, "StateMachines::Diagram::Introspection"]]);
