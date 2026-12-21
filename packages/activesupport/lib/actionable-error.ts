import { fetch } from "@blazetrails/ruby-compat/hash";
import {
  classModule,
  extend,
  isModuleIncluded,
  rbObjIsKindOf,
} from "@blazetrails/ruby-compat/include";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { classAttribute } from "./class-attribute.js";
import { Concern } from "./concern.js";

export class NonActionable extends StandardError {
  constructor(message?: string) {
    super(message);
    this.name = "NonActionable";
  }
}

type Actions = Record<string, () => unknown>;

export const ClassMethods = {
  action(this: object, name: string, block: () => unknown): void {
    (this as { _actions: Actions })._actions[name] = block;
  },
};

export class ActionableError {
  static readonly [classModule] = true;
  static readonly ClassMethods = ClassMethods;

  static actions(error: unknown): Actions {
    if (
      rbObjIsKindOf(error, ActionableError) ||
      (typeof error === "function" && isModuleIncluded(error, ActionableError))
    ) {
      return (error as { _actions: Actions })._actions;
    } else {
      return {};
    }
  }

  static async dispatch(error: unknown, name: string): Promise<unknown> {
    try {
      return await fetch<() => unknown>(this.actions(error), name)();
    } catch (e) {
      if (!(e instanceof KeyError)) throw e;
      throw new NonActionable(`Cannot find action "${name}"`);
    }
  }
}
extend(ActionableError, Concern).included(null, function (this: object) {
  classAttribute.call(this, "_actions", { default: {} });
});

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => ActionableError, null, "ActiveSupport::ActionableError"],
  [() => ClassMethods, null, "ActiveSupport::ActionableError::ClassMethods"],
  [() => NonActionable, null, "ActiveSupport::ActionableError::NonActionable"],
]);
