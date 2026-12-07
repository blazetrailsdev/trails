import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { inherited } from "@blazetrails/ruby-compat/include";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { rbClassSuperclass, rbInspect } from "@blazetrails/ruby-compat/object";
import { DescendantsTracker } from "@blazetrails/activesupport";
import { OrmAdapter } from "./orm-adapter.js";

export class Base {
  readonly klass: unknown;

  /** @noRailsEquivalent PERMANENT */
  static [inherited](adapter: typeof Base): void {
    OrmAdapter.adapters().push(adapter);
  }

  constructor(klass: unknown) {
    const chain: (typeof Base)[] = [];
    for (let k = new.target; k !== Base; k = rbClassSuperclass(k)!) chain.unshift(k);
    for (const k of chain) DescendantsTracker.registerSubclass(rbClassSuperclass(k)!, k);
    this.klass = klass;
  }

  columnNames(): unknown {
    throw new NotSupportedError();
  }

  getBang(_id: unknown): unknown {
    throw new NotSupportedError();
  }

  get(_id: unknown): unknown {
    throw new NotSupportedError();
  }

  findFirst(_options: Record<string, unknown> = {}): unknown {
    throw new NotSupportedError();
  }

  findAll(_options: Record<string, unknown> = {}): unknown {
    throw new NotSupportedError();
  }

  createBang(_attributes: Record<string, unknown> = {}): unknown {
    throw new NotSupportedError();
  }

  destroy(_object: unknown): unknown {
    throw new NotSupportedError();
  }

  /** @internal */
  protected isValidObject(object: unknown): boolean {
    return (object as object | null | undefined)?.constructor === this.klass;
  }

  /** @internal */
  protected wrapKey(key: unknown): unknown {
    return Array.isArray(key) ? (key[0] ?? null) : key;
  }

  /** @internal */
  protected extractConditionsBang(
    options: Record<string, unknown> = {},
  ): [unknown, [unknown, string][], unknown, unknown] {
    const order = this.normalizeOrder(hashDelete(options, "order"));
    const limit = hashDelete(options, "limit");
    const offset = hashDelete(options, "offset");
    const deleted = hashDelete(options, "conditions");
    const conditions = deleted != null && deleted !== false ? deleted : options;

    return [conditions, order, limit, offset];
  }

  /** @internal */
  protected normalizeOrder(order: unknown): [unknown, string][] {
    order = rbFArray(order);

    if (
      (order as unknown[]).length === 2 &&
      !Array.isArray((order as unknown[])[0]) &&
      ["asc", "desc"].includes((order as unknown[])[1] as string)
    ) {
      order = [order];
    } else {
      order = (order as unknown[]).map((pair) => (Array.isArray(pair) ? pair : [pair, "asc"]));
    }

    for (const pair of order as unknown[][]) {
      if (pair.length !== 2) {
        throw new ArgumentError(
          `each order clause must be a pair (unknown clause ${rbInspect(pair)})`,
        );
      }
      if (!["asc", "desc"].includes(pair[1] as string)) {
        throw new ArgumentError(
          `order must be specified with :asc or :desc (unknown key ${rbInspect(pair[1])})`,
        );
      }
    }

    return order as [unknown, string][];
  }
}

export class NotSupportedError extends NotImplementedError {
  override toString(): string {
    return "method not supported by this orm adapter";
  }
}

OrmAdapter.Base = Base;
OrmAdapter.NotSupportedError = NotSupportedError;
