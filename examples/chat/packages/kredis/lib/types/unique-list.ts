import { rbFArray, uniq } from "@blazetrails/ruby-compat/array";
import type { Proxy } from "./proxy.js";
import { List } from "./list.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface UniqueList extends Pick<Proxy, "multi"> {}

export class UniqueList extends List {
  static {
    this.proxying("multi", "ltrim", "isExists");
  }

  declare typed: string;
  declare limit: number | null | undefined;

  override async prepend(elements: unknown): Promise<unknown> {
    elements = uniq(rbFArray(elements));
    if ((elements as unknown[]).length === 0) return null;

    return this.multi(async () => {
      await this.remove(elements);
      await super.prepend(elements);
      if (this.limit != null) await this.ltrim(0, this.limit - 1);
    });
  }

  override async append(elements: unknown): Promise<unknown> {
    elements = uniq(rbFArray(elements));
    if ((elements as unknown[]).length === 0) return null;

    return this.multi(async () => {
      await this.remove(elements);
      await super.append(elements);
      if (this.limit != null) await this.ltrim(-this.limit, -1);
    });
  }

  declare push: UniqueList["append"];

  static {
    this.prototype.push = this.prototype.append;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => UniqueList, null, "Kredis::Types::UniqueList"]]);
