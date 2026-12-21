import { ARRAY_METHOD_TABLE } from "@blazetrails/ruby-compat/array";
import { slice } from "@blazetrails/ruby-compat/hash";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";

type State = Readonly<Record<string, unknown>>;

const difference = ARRAY_METHOD_TABLE.difference as <T>(self: T[], other: T[]) => T[];

export class Diff {
  a: State;
  b: State;

  constructor(kwargs: { a?: State; b?: State } = {}, block?: (diff: Diff) => void) {
    const a = Object.hasOwn(kwargs, "a") ? kwargs.a! : this.snapshot();
    const b = Object.hasOwn(kwargs, "b") ? kwargs.b! : ENV;
    this.a = a;
    this.b = b;
    try {
      block?.(this);
    } finally {
      if (block) this.b = this.snapshot();
    }
  }

  get added(): Record<string, unknown> {
    const { a, b } = this;
    return slice(b, ...difference(Object.keys(b), Object.keys(a)));
  }

  get removed(): Record<string, unknown> {
    const { a, b } = this;
    return slice(a, ...difference(Object.keys(a), Object.keys(b)));
  }

  get changed(): Record<string, [unknown, unknown]> {
    const { a, b } = this;
    return Object.fromEntries(
      difference(Object.entries(slice(b, ...Object.keys(a))), Object.entries(a)).map(([k, v]) => [
        k,
        [a[k], v],
      ]),
    );
  }

  get env(): Record<string, unknown> {
    return {
      ...slice(this.b, ...[...Object.keys(this.added), ...Object.keys(this.changed)]),
      ...Object.fromEntries(Object.entries(this.removed).map(([k, _v]) => [k, null])),
    };
  }

  isAny(): boolean {
    return [this.added, this.removed, this.changed].some((h) => Object.keys(h).length > 0);
  }

  /** @internal */
  private snapshot(): State {
    return Object.freeze({ ...ENV });
  }
}
