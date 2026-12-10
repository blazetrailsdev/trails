import { toI } from "@blazetrails/ruby-compat/numeric";
import { TopLevel } from "@blazetrails/ruby-compat/object";

import type { Options } from "../../pagy.js";
import { Pagy } from "../../pagy.js";

interface Countish {
  count(column?: unknown): Promise<unknown> | unknown;
  groupValues: unknown[];
  unscope(...args: unknown[]): { pick(...args: unknown[]): Promise<unknown> };
}

export const Countable = {
  async getCount(collection: unknown, options: Options): Promise<number> {
    if (Array.isArray(collection) && collection.constructor === Array) return collection.length;
    const constants = TopLevel as {
      ActiveRecord?: { Relation?: abstract new (...args: never[]) => unknown };
    };
    const Relation = constants.ActiveRecord?.Relation;
    if (!(Relation != null && collection instanceof Relation)) {
      return (await (collection as Countish).count()) as number;
    }

    const relation = collection as Countish;
    let count: unknown;
    if (
      options.countOver != null &&
      options.countOver !== false &&
      relation.groupValues.length > 0
    ) {
      const Arel = await import("@blazetrails/arel");
      const sql = Arel.star().count().over(new Arel.Nodes.Grouping([]));
      count = toI(await relation.unscope(":order").pick(sql));
    } else {
      count = await relation.count(":all");
    }

    return typeof count === "object" && count !== null
      ? count instanceof Map
        ? count.size
        : Object.keys(count).length
      : (count as number);
  },
};

Pagy.Countable = Countable;
