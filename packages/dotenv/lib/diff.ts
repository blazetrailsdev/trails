import { slice } from "@blazetrails/ruby-compat/hash";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { rbEql } from "@blazetrails/ruby-compat/rb-equal";

type State = Readonly<Record<string, unknown>>;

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
    return slice(b, ...Object.keys(b).filter((k) => !Object.keys(a).includes(k)));
  }

  get removed(): Record<string, unknown> {
    const { a, b } = this;
    return slice(a, ...Object.keys(a).filter((k) => !Object.keys(b).includes(k)));
  }

  get changed(): Record<string, [unknown, unknown]> {
    const { a, b } = this;
    return Object.fromEntries(
      Object.entries(slice(b, ...Object.keys(a)))
        .filter(([k, v]) => !Object.entries(a).some(([ak, av]) => ak === k && rbEql(av, v)))
        .map(([k, v]) => [k, [a[k], v]]),
    );
  }

  get env(): Record<string, unknown> {
    return {
      ...slice(this.b, ...[...Object.keys(this.added), ...Object.keys(this.changed)]),
      ...Object.fromEntries(Object.entries(this.removed).map(([k]) => [k, null])),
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
