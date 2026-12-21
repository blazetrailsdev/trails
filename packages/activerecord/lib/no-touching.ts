import { IsolatedExecutionState } from "@blazetrails/activesupport";
import { rbClassInheritedP, rbCallSuper } from "@blazetrails/ruby-compat/include";
import type { Base } from "./base.js";

export const NoTouching = {
  isNoTouching,
};

/** @internal */
function klasses(): Array<typeof Base> {
  return (
    IsolatedExecutionState.get<Array<typeof Base>>("active_record_no_touching_classes") ??
    IsolatedExecutionState.set("active_record_no_touching_classes", [])
  );
}

export function noTouching<R>(modelClass: typeof Base, fn: () => R | Promise<R>): Promise<R> {
  return applyTo(modelClass, fn);
}

export function isAppliedTo(klass: typeof Base): boolean {
  return klasses().some((k) => rbClassInheritedP(klass, k));
}

/** @missingRailsName class — PERMANENT */
export function isNoTouching(this: Base): boolean {
  return isAppliedTo(this.constructor);
}

export function touchLater(this: Base, ...args: unknown[]): Promise<void> | undefined {
  if (!isNoTouching.call(this)) {
    return rbCallSuper(this, touchLater, ...args) as Promise<void>;
  }
}

export function touch(this: Base, ...args: unknown[]): Promise<boolean> | undefined {
  if (!isNoTouching.call(this)) {
    return rbCallSuper(this, touch, ...args) as Promise<boolean>;
  }
}

/** @inventedArm fork — PERMANENT */
export function applyTo<R>(klass: typeof Base, fn: () => R | Promise<R>): Promise<R> {
  return IsolatedExecutionState.fork("active_record_no_touching_classes", async () => {
    try {
      klasses().push(klass);
      return await fn();
    } finally {
      klasses().pop();
    }
  });
}

Object.assign(NoTouching, {
  touchLater,
  touch,
});
