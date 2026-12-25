import { include } from "@blazetrails/ruby-compat/include";
import { Singleton } from "@blazetrails/ruby-compat/singleton";
import { symInspect } from "./sym-inspect.js";

/** @noRailsEquivalent PERMANENT */
export interface MatchContext {
  from?: unknown;
}

export abstract class Matcher {
  readonly values: readonly unknown[];

  constructor(values: unknown = []) {
    this.values = Array.isArray(values) ? values : [values];
  }

  abstract matches(value: unknown, context?: MatchContext): boolean;

  abstract description(): string;

  filter<T>(values: readonly T[]): T[] {
    return [...new Set(this.values)].filter((value) => values.includes(value as T)) as T[];
  }
}

export class AllMatcher extends Matcher {
  declare static instance: () => AllMatcher;

  except(...other: unknown[]): BlacklistMatcher {
    return new BlacklistMatcher(other.flat());
  }

  matches(_value: unknown, _context: MatchContext = {}): boolean {
    return true;
  }

  override filter<T>(values: readonly T[]): T[] {
    return [...values];
  }

  description(): string {
    return "all";
  }
}
include(AllMatcher, Singleton);

export class WhitelistMatcher extends Matcher {
  matches(value: unknown, _context: MatchContext = {}): boolean {
    return this.values.includes(value);
  }

  description(): string {
    return this.values.length === 1 ? symInspect(this.values[0]) : symInspect(this.values);
  }
}

export class BlacklistMatcher extends Matcher {
  matches(value: unknown, _context: MatchContext = {}): boolean {
    return !this.values.includes(value);
  }

  override filter<T>(values: readonly T[]): T[] {
    return values.filter((value) => !this.values.includes(value));
  }

  description(): string {
    return `all - ${this.values.length === 1 ? symInspect(this.values[0]) : symInspect(this.values)}`;
  }
}

export class LoopbackMatcher extends Matcher {
  declare static instance: () => LoopbackMatcher;

  matches(value: unknown, context: MatchContext): boolean {
    return context.from === value;
  }

  description(): string {
    return "same";
  }
}
include(LoopbackMatcher, Singleton);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => AllMatcher, null, "StateMachines::AllMatcher"],
  [() => BlacklistMatcher, null, "StateMachines::BlacklistMatcher"],
  [() => LoopbackMatcher, null, "StateMachines::LoopbackMatcher"],
  [() => Matcher, null, "StateMachines::Matcher"],
  [() => WhitelistMatcher, null, "StateMachines::WhitelistMatcher"],
]);
