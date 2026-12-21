import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { rbEql } from "@blazetrails/ruby-compat/rb-equal";

type State = Readonly<Record<string, unknown>>;

export class Diff {
  a: State;
  b: State;

  constructor(
    { a = this.snapshot(), b = ENV }: { a?: State; b?: State } = {},
    block?: (diff: Diff) => void,
  ) {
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
    return Object.fromEntries(
      Object.keys(b)
        .filter((k) => !Object.hasOwn(a, k))
        .map((k) => [k, b[k]]),
    );
  }

  get removed(): Record<string, unknown> {
    const { a, b } = this;
    return Object.fromEntries(
      Object.keys(a)
        .filter((k) => !Object.hasOwn(b, k))
        .map((k) => [k, a[k]]),
    );
  }

  get changed(): Record<string, [unknown, unknown]> {
    const { a, b } = this;
    return Object.fromEntries(
      Object.keys(a)
        .filter((k) => Object.hasOwn(b, k))
        .map((k): [string, unknown] => [k, b[k]])
        .filter(([k, v]) => !rbEql(a[k], v))
        .map(([k, v]) => [k, [a[k], v]]),
    );
  }

  get env(): Record<string, unknown> {
    const { b } = this;
    return {
      ...Object.fromEntries(
        [...Object.keys(this.added), ...Object.keys(this.changed)].map((k) => [k, b[k]]),
      ),
      ...Object.fromEntries(Object.keys(this.removed).map((k) => [k, null])),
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
