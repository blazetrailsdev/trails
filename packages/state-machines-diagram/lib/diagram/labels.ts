import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { Method } from "@blazetrails/ruby-compat/method";
import { rbInspect, rtest } from "@blazetrails/ruby-compat/object";
import { rbEqq } from "@blazetrails/ruby-compat/rb-equal";
import type { StateGuard } from "@blazetrails/state-machines/branch";
import type { Callable } from "@blazetrails/state-machines/eval-helpers";
import type { StateName } from "@blazetrails/state-machines/namespaces";
import type { CallbackStep, ConditionTokens, LabeledCallback } from "./introspection.js";

const COMPOUND = /[\s&|]|^!/;
const CALLABLE = [String, Function, Method];

export const Labels = {
  stateText(name: StateName): string {
    return name === null ? "nil" : name;
  },

  stateGuardToken(kind: string, requirements: StateGuard): string {
    const pairs = Object.entries(requirements).map(
      ([machineName, state]) => `${machineName}=${Labels.stateText(state)}`,
    );
    return pairs.length === 1 ? `${kind} ${pairs[0]}` : `${kind} (${pairs.join(", ")})`;
  },

  conditionTokens(condition: unknown): string[] {
    if (!rtest(condition)) return [];

    return (Array.isArray(condition) ? (condition as unknown[]) : [condition]).map((item) => {
      if (!CALLABLE.some((it) => rbEqq(it, item))) {
        throw new ArgumentError(
          `${rbInspect(item)} is not a condition the core can evaluate ` +
            "(a Symbol, String, Proc or Method)",
        );
      }

      return Labels.actionLabel(item as Callable);
    });
  },

  conditionPhrases(conditions: ConditionTokens): string[] {
    return Object.entries(conditions).flatMap(([kind, value]) => {
      if (["if", "unless"].includes(kind)) {
        return (value as string[]).map((it) => `${kind} ${Labels.conditionTerm(it)}`);
      }

      return [Labels.stateGuardToken(kind, value as StateGuard)];
    });
  },

  actionList(sequence: readonly CallbackStep[]): string {
    return sequence
      .filter((it) => it.phase !== "exit")
      .map((it) => Labels.callbackText(it))
      .join(", ");
  },

  callbackText(callback: LabeledCallback): string {
    const phrases = Labels.conditionPhrases(callback.conditions);
    return phrases.length === 0 ? callback.label : `${callback.label} (${phrases.join(" && ")})`;
  },

  conditionTerm(token: string): string {
    return COMPOUND.test(token) ? `(${token})` : token;
  },

  guardExpression(conditions: ConditionTokens): string | null {
    const terms = Object.entries(conditions).flatMap(([kind, value]) => {
      switch (kind) {
        case "if":
          return (value as string[]).map((it) => Labels.conditionTerm(it));
        case "unless":
          return (value as string[]).map((it) => `!${Labels.conditionTerm(it)}`);
        default:
          return [Labels.stateGuardToken(kind, value as StateGuard)];
      }
    });
    return terms.length === 0 ? null : terms.join(" && ");
  },

  actionLabel(action: Callable): string {
    if (typeof action === "function" || action instanceof Method) {
      return Labels.callableLabel(action);
    } else {
      return action;
    }
  },

  callableLabel(callable: Exclude<Callable, string>): string {
    const method =
      callable instanceof Method ? callable : new Method(null, callable.name, callable);
    const [file, line] = method.sourceLocation() ?? [null, null];
    if (file !== null) return `lambda@${File.basename(file)}:${line}`;

    const symbol = /\(&(:\S+)\)/.exec(rbInspect(callable))?.[1];
    return symbol === undefined ? "lambda" : `&${symbol}`;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Labels, null, "StateMachines::Diagram::Labels"]]);
