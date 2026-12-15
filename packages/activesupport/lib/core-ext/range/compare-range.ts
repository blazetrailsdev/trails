import { prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Range } from "@blazetrails/ruby-compat/range";

declare module "@blazetrails/ruby-compat/range" {
  interface Range<T> {
    caseEquals(value: Range<T> | T): boolean;
    isInclude(value: Range<T> | T): boolean;
  }
}

export function caseEquals<T>(this: Range<T>, value: Range<T> | T): boolean {
  if (value instanceof Range) {
    return this.cover(value);
  } else {
    return rbCallSuper(this, caseEquals, value) as boolean;
  }
}

export function isInclude<T>(this: Range<T>, value: Range<T> | T): boolean {
  if (value instanceof Range) {
    return this.cover(value);
  } else {
    return rbCallSuper(this, isInclude, value) as boolean;
  }
}

prepend(Range, { caseEquals, isInclude });
